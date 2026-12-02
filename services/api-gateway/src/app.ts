import express, { type Request } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { httpLoggerStream, logger } from './utils/logger';
import { config } from './config';

const app = express();

// ---------------------------------------------------------------------------
// Trust proxy (necessario per IP detection dietro reverse proxy)
// ---------------------------------------------------------------------------
if (config.trustProxy) {
  app.set('trust proxy', 1);
}

// ---------------------------------------------------------------------------
// Sicurezza
// ---------------------------------------------------------------------------
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// ---------------------------------------------------------------------------
// CDN — file statici (PRIMA del CORS globale per evitare conflitto credentials)
// ---------------------------------------------------------------------------
app.use('/cdn', cors({
  origin: config.cdn.allowedOrigins,
  credentials: false,
  methods: ['GET', 'HEAD'],
}), express.static(config.cdn.storagePath, {
  maxAge: config.cdn.maxAge,
  immutable: config.cdn.immutable,
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!config.isProduction) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  },
}));

// ---------------------------------------------------------------------------
// CORS globale
// ---------------------------------------------------------------------------
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);

    if (config.cors.allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      logger.warn(`[CORS] Origine bloccata: ${origin}`);
      callback(new Error(`Origine ${origin} non consentita dal CORS`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'Cookie',
    'X-Requested-With',
    'X-Session-Id',
    'X-Tenpenny-Documents-Build',
  ],
  optionsSuccessStatus: 200,
}));

// ---------------------------------------------------------------------------
// Middleware generali
// ---------------------------------------------------------------------------
app.use(compression({
  filter: (req, res) => {
    const ct = res.getHeader('content-type');
    if (ct && String(ct).includes('text/event-stream')) return false;
    return compression.filter(req, res);
  },
}));
app.use(cookieParser());
app.use(morgan('combined', { stream: httpLoggerStream }));

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

// --- /documents ----

const { unauthenticated, authenticated, buildBypassSecret, disabled: documentsRateLimitDisabled } =
  config.rateLimit.documents;

/** Evita 429 durante next build / ISR (molte richieste parallele). */
function shouldSkipDocumentsRateLimit(req: Request): boolean {
  if (documentsRateLimitDisabled) return true;
  if (!config.isProduction) return true;
  if (!buildBypassSecret) return false;
  return req.get('x-tenpenny-documents-build') === buildBypassSecret;
}

const documentsRateLimitUnauth = rateLimit({
  windowMs: unauthenticated.windowMs,
  max: unauthenticated.max,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !!req.cookies?.auth_token || shouldSkipDocumentsRateLimit(req),
  // Rimosso keyGenerator custom - usa default (normalizza IPv6 automaticamente)
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: 'Troppe richieste. Riprova più tardi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: unauthenticated.windowMs / 1000,
      timestamp: new Date().toISOString(),
    });
  },
});

const documentsRateLimitAuth = rateLimit({
  windowMs: authenticated.windowMs,
  max: authenticated.max,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.cookies?.auth_token || shouldSkipDocumentsRateLimit(req),
  keyGenerator: (req) => req.cookies?.auth_token || 'unknown',
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: 'Troppe richieste. Riprova più tardi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: authenticated.windowMs / 1000,
      timestamp: new Date().toISOString(),
    });
  },
});

// --- /auth — fallback IP (60 req/min) ----------------------------------
// Rete di sicurezza gateway-level: il backend ha limiti granulari per endpoint,
// ma questo blocca rafiche anomale prima che raggiungano il backend.
const authRateLimitGateway = rateLimit({
  windowMs: config.rateLimit.auth.windowMs,
  max: config.rateLimit.auth.max,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => !config.isProduction,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: 'Troppe richieste. Riprova più tardi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: config.rateLimit.auth.windowMs / 1000,
      timestamp: new Date().toISOString(),
    });
  },
});

// --- /bot-api — il servizio AI esterno (60 req/min per IP) ----------------
// Una risposta del bot fa 3-4 chiamate (aspetto, meteo, conoscenza, messaggio): il backend ha il suo limite, questo è lo scudo prima.
const botApiRateLimitGateway = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => !config.isProduction,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: 'Troppe richieste. Riprova più tardi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: 60,
      timestamp: new Date().toISOString(),
    });
  },
});

// --- /game — fallback IP (300 req/min) ---------------------------------
// Il modulo game non ha rate limit propri: questo è l'unico scudo attuale.
const gameRateLimitGateway = rateLimit({
  windowMs: config.rateLimit.game.windowMs,
  max: config.rateLimit.game.max,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => !config.isProduction,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: 'Troppe richieste. Riprova più tardi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: config.rateLimit.game.windowMs / 1000,
      timestamp: new Date().toISOString(),
    });
  },
});

// ---------------------------------------------------------------------------
// Configurazione servizi proxy
// ---------------------------------------------------------------------------
interface ServiceConfig {
  target: string;
  timeout: number;
}

const BACKEND = config.backend.url;

const services: Record<string, ServiceConfig> = {
  auth:      { target: `${BACKEND}/auth`,      timeout: config.proxy.defaultTimeout },
  game:      { target: `${BACKEND}/game`,      timeout: config.proxy.defaultTimeout },
  forum:     { target: `${BACKEND}/forum`,      timeout: config.proxy.defaultTimeout },
  documents: { target: `${BACKEND}/documents`,  timeout: config.proxy.documentsTimeout },
  admin:     { target: `${BACKEND}/admin`,      timeout: config.proxy.defaultTimeout },
  // API a cui il servizio AI esterno risponde (chat dei bot): autenticata dal backend con un token per evento.
  'bot-api': { target: `${BACKEND}/bot-api`,    timeout: config.proxy.defaultTimeout },
};

function createServiceProxy(name: string, svc: ServiceConfig) {
  return createProxyMiddleware({
    target: svc.target,
    changeOrigin: true,
    timeout: svc.timeout,
    on: {
      proxyReq: (proxyReq: any, req: any) => {
        proxyReq.setHeader('X-Forwarded-By', 'TenPennyNovels-Gateway');
        proxyReq.setHeader('X-Service-Route', name);

        if (req.headers.cookie) {
          proxyReq.setHeader('Cookie', req.headers.cookie);
        }
        if (req.headers.authorization) {
          proxyReq.setHeader('Authorization', req.headers.authorization);
        }
      },
      proxyRes: (proxyRes: any, _req: any, res: any) => {
        if (proxyRes.headers['set-cookie']) {
          res.setHeader('set-cookie', proxyRes.headers['set-cookie']);
        }
      },
      error: (err: any, _req: any, res: any) => {
        logger.error(`Errore proxy ${name}:`, { error: err.message, target: svc.target });
        if (!res.headersSent && typeof res.status === 'function') {
          res.status(502).json({
            success: false,
            error: `Servizio ${name} temporaneamente non disponibile`,
            code: 'SERVICE_UNAVAILABLE',
            timestamp: new Date().toISOString(),
          });
        }
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Health check (PRIMA delle route proxy)
// ---------------------------------------------------------------------------
app.get('/health', async (_req, res) => {
  // /auth, /game e /admin sono lo stesso processo: si interroga solo il suo /health
  // (i prefissi non ne hanno uno proprio e quello di /admin richiederebbe l'autenticazione).
  const healthChecks: Record<string, string> = {
    backend: `${BACKEND}/health`,
  };

  interface ServiceStatus {
    status: 'healthy' | 'unhealthy' | 'unreachable';
    url: string;
    data?: unknown;
    error?: string;
  }

  const servicesStatus: Record<string, ServiceStatus> = {};

  for (const [name, url] of Object.entries(healthChecks)) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'TenPennyNovels-Gateway-Health-Check' },
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const json = await response.json() as Record<string, unknown>;
        servicesStatus[name] = { status: 'healthy', url, data: json.data ?? json };
      } else {
        servicesStatus[name] = { status: 'unhealthy', url, error: `HTTP ${response.status}` };
      }
    } catch (error) {
      servicesStatus[name] = {
        status: 'unreachable',
        url,
        error: (error as Error).message,
      };
      logger.warn(`Health check ${name} fallito:`, { error: (error as Error).message });
    }
  }

  const statuses = Object.values(servicesStatus);
  const unhealthy = statuses.filter((s) => s.status !== 'healthy').length;
  const overallStatus = unhealthy === 0 ? 'healthy' : unhealthy < statuses.length ? 'degraded' : 'unhealthy';

  res.json({
    success: true,
    data: {
      gateway: {
        service: 'TenPennyNovels API Gateway',
        status: overallStatus,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
      },
      services: servicesStatus,
      summary: {
        total: statuses.length,
        healthy: statuses.length - unhealthy,
        unhealthy,
        overallStatus,
      },
    },
  });
});

// ---------------------------------------------------------------------------
// Socket.IO WebSocket proxy (DEVE essere prima delle route HTTP)
// ---------------------------------------------------------------------------
app.use(createProxyMiddleware({
  target: BACKEND,
  changeOrigin: true,
  ws: true,
  timeout: config.proxy.socketTimeout,
  pathFilter: '/socket.io/**',
  on: {
    proxyReq: (proxyReq: any, req: any) => {
      if (req.headers.cookie) proxyReq.setHeader('Cookie', req.headers.cookie);
      proxyReq.setHeader('X-Forwarded-By', 'TenPennyNovels-Gateway');
      proxyReq.setHeader('X-Service-Route', 'socketio');
    },
    error: (err: any, _req: any, res: any) => {
      logger.error('Errore proxy Socket.IO:', { error: err.message });
      if (!res.headersSent && typeof res.status === 'function') {
        res.status(502).json({
          success: false,
          error: 'Servizio WebSocket temporaneamente non disponibile',
          code: 'WEBSOCKET_UNAVAILABLE',
        });
      }
    },
  },
}));

// ---------------------------------------------------------------------------
// Debug middleware unificato (solo in dev)
// ---------------------------------------------------------------------------
if (!config.isProduction) {
  const debugRoutes = ['/auth', '/game', '/forum', '/documents', '/admin'];
  for (const route of debugRoutes) {
    app.use(route, (req, _res, next) => {
      logger.debug(`[${route.slice(1).toUpperCase()}] ${req.method} ${req.originalUrl}`);
      next();
    });
  }
}

// Rimuovi accept-encoding per semantic-search (SSE)
app.use('/documents', (req, _res, next) => {
  if (req.url.includes('semantic-search')) {
    delete req.headers['accept-encoding'];
  }
  next();
});

// Rate limiting su /documents
app.use('/documents', documentsRateLimitUnauth, documentsRateLimitAuth);

// Rate limiting di fallback su /auth e /game
app.use('/auth', authRateLimitGateway);
app.use('/game', gameRateLimitGateway);
app.use('/bot-api', botApiRateLimitGateway);

// Route proxy verso il backend
for (const [name, svc] of Object.entries(services)) {
  app.use(`/${name}`, createServiceProxy(name, svc));
}

// ---------------------------------------------------------------------------
// Segnalazioni CSP dai quattro siti (header Content-Security-Policy-Report-Only nei next.config)
// ---------------------------------------------------------------------------
// Il browser le manda senza credenziali: nessuna autenticazione possibile, quindi limite stretto per IP, corpo
// piccolo e nei log solo i campi utili, troncati (il contenuto è scelto da chi chiama).
const cspReportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => !config.isProduction,
  handler: (_req, res) => { res.status(204).end(); },
});

const cspField = (value: unknown): string | undefined =>
  typeof value === 'string' ? value.slice(0, 300) : undefined;

app.post(
  '/csp-report',
  cspReportLimiter,
  // Corpo letto grezzo e interpretato qui sotto: chiunque può chiamare questa rotta, e un JSON malformato o troppo
  // grande non deve diventare un 500 con stack nei log.
  express.raw({ type: () => true, limit: '16kb' }),
  (req: express.Request, res: express.Response) => {
    let body: unknown;
    try {
      body = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '');
    } catch {
      res.status(204).end();
      return;
    }
    const first: unknown = Array.isArray(body) ? body[0] : body;
    const envelope = (first && typeof first === 'object' ? first : {}) as Record<string, unknown>;
    const raw = envelope['csp-report'] ?? envelope.body;
    const report = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    logger.warn('[CSP] violazione segnalata', {
      page: cspField(report['document-uri'] ?? report.documentURL),
      directive: cspField(report['effective-directive'] ?? report['violated-directive'] ?? report.effectiveDirective),
      blocked: cspField(report['blocked-uri'] ?? report.blockedURL),
      source: cspField(report['source-file'] ?? report.sourceFile),
    });
    res.status(204).end();
  },
  // Corpo oltre il limite o illeggibile: si scarta in silenzio.
  (_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(204).end();
  },
);

// Body parsing (solo per rotte NON proxied, come /, /health)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ---------------------------------------------------------------------------
// Root endpoint
// ---------------------------------------------------------------------------
app.get('/', (_req, res) => {
  res.json({
    success: true,
    data: {
      service: 'TenPennyNovels API Gateway',
      version: '1.0.0',
      routes: ['/auth', '/game', '/forum', '/documents', '/admin', '/cdn', '/socket.io'],
      endpoints: { health: '/health', info: '/' },
    },
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------
app.use((req, res) => {
  logger.warn('Rotta non trovata', {
    url: req.originalUrl,
    method: req.method,
    origin: req.get('Origin'),
    ip: req.ip,
  });

  res.status(404).json({
    success: false,
    error: 'Rotta API Gateway non trovata',
    code: 'ROUTE_NOT_FOUND',
    requested_url: req.originalUrl,
    method: req.method,
    available_prefixes: ['/auth', '/game', '/forum', '/admin', '/documents', '/cdn', '/socket.io'],
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// Error handler globale
// ---------------------------------------------------------------------------
app.use((error: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('Errore non gestito nel gateway:', {
    error: error.message,
    stack: error.stack,
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
  });

  res.status(500).json({
    success: false,
    error: config.isProduction ? 'Errore interno del gateway' : error.message,
    code: 'INTERNAL_GATEWAY_ERROR',
    timestamp: new Date().toISOString(),
  });
});

export default app;
