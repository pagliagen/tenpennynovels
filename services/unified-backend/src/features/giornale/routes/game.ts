import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { AuthMiddleware } from '@modules/game/middleware/auth';
import { requireGamePermission } from '@modules/game/middleware/gamePermissions';
import { NewspaperController } from '../controllers/NewspaperController';

const router = Router();

// Il limiter sta prima dell'auth (che fa accessi a DB/Redis): chiave su IP.
const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
});

router.get('/newspaper',
  readLimiter,
  AuthMiddleware.requireCharacterAuth,
  requireGamePermission('game:newspaper:read'),
  NewspaperController.listActive,
);

export default router;
