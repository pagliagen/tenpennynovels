import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { OnGameMessageController } from '../controllers/OnGameMessageController';
import { AuthMiddleware } from '../middleware/auth';

const router = Router();

/**
 * On-Game Messages Routes (Victorian postal system - IN-CHARACTER)
 *
 * Rate Limiting Strategy:
 * - POST /game/messages: 20 req/min (writing data)
 * - DELETE /game/messages/:id: 30 req/min (data modification)
 * - GET endpoints: Managed by API Gateway (read-only, lower risk)
 *
 * Endpoints:
 * - POST /game/messages - Nuovo messaggio (posta/telefonata: 1 destinatario; evento: più destinatari)
 * - POST /game/ongame-threads/:id/messages - Risposta in una conversazione
 * - GET /game/ongame-threads - List all threads (paginated)
 * - GET /game/ongame-threads/:id - Get thread with messages
 * - DELETE /game/messages/:id - Soft delete message
 */

// ✅ SECURITY: Rate limiting for write operations (POST/DELETE)
const sendMessageLimiter = rateLimit({
  windowMs: 60 * 1000,  // 1 minute
  max: 20,              // 20 messages per minute
  keyGenerator: (req) => req.user?.userId || ipKeyGenerator(req.ip ?? '') || 'unknown',
  skip: (req) => !req.user,  // Skip if not authenticated
  handler: (_req, res) => {
    res.status(429).json({
      result: false,
      error: 'Troppe richieste. Aspetta un momento prima di inviare altri messaggi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: 60
    });
  }
});

const deleteMessageLimiter = rateLimit({
  windowMs: 60 * 1000,  // 1 minute
  max: 30,              // 30 deletions per minute
  keyGenerator: (req) => req.user?.userId || ipKeyGenerator(req.ip ?? '') || 'unknown',
  skip: (req) => !req.user,
  handler: (_req, res) => {
    res.status(429).json({
      result: false,
      error: 'Troppe richieste. Aspetta un momento prima di eliminare altri messaggi.',
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: 60
    });
  }
});

// All routes require user auth + character context
router.use(AuthMiddleware.requireUserAuth);
router.use(AuthMiddleware.requireCharacterContext);

// Send on-game message (multi-recipient support)
// BLOCKED for DRAFT characters (only APPROVED can send): garantito dal default
// requireApproved del middleware. Prima di quel default il commento era falso —
// né il middleware né OnGameMessageController verificavano playerStatus, e un
// draft poteva inviare messaggi on-game.
// ✅ SECURITY: Rate limited (20 req/min)
router.post('/messages',
  sendMessageLimiter,
  AuthMiddleware.requireGameplayRoles(['player']),
  OnGameMessageController.sendMessage
);

// List all threads (paginated)
// ℹ️ Rate limited by API Gateway
router.get('/ongame-threads',
  OnGameMessageController.getThreads
);

// Ricerca nel testo dei messaggi (ids delle conversazioni): PRIMA di `/:id`
router.get('/ongame-threads/search',
  OnGameMessageController.search
);

// Get thread with messages
// ℹ️ Rate limited by API Gateway
router.get('/ongame-threads/:id',
  OnGameMessageController.getThread
);

// Segna letta ogni conversazione («Segna tutto come letto»)
router.post('/ongame-threads/read-all',
  OnGameMessageController.markAllRead
);

// Segna letta la conversazione (la tiene aperta chi riceve un messaggio dal vivo)
router.post('/ongame-threads/:id/read',
  OnGameMessageController.markRead
);

// Esce da un evento (solo `evento`: le altre tipologie sono a coppia)
router.post('/ongame-threads/:id/leave',
  OnGameMessageController.leaveEvent
);

// Risposta in una conversazione esistente (gli eventi si scrivono solo da qui)
router.post('/ongame-threads/:id/messages',
  sendMessageLimiter,
  AuthMiddleware.requireGameplayRoles(['player']),
  OnGameMessageController.reply
);

// Delete message (soft delete)
// Solo il mittente, entro 5 minuti (master: sempre)
// ✅ SECURITY: Rate limited (30 req/min)
router.delete('/messages/:id',
  deleteMessageLimiter,
  OnGameMessageController.deleteMessage
);

export default router;
