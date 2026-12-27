import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthMiddleware } from '@modules/game/middleware/auth';
import { ChatSceneController } from '../controllers/ChatSceneController';

const router = Router();

// Solo lettura — stesso stile read limiter di characterMasterNotes.ts/characterDiary.ts.
const chatScenesReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: {
    result: false,
    error: 'Troppe richieste, riprova più tardi.',
    code: 'CHAT_SCENES_RATE_LIMIT_EXCEEDED',
    timestamp: new Date().toISOString()
  }
});

// Scrittura — stesso stile write limiter di characterDiary.ts.
const chatScenesWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: {
    result: false,
    error: 'Troppe richieste, riprova più tardi.',
    code: 'CHAT_SCENES_RATE_LIMIT_EXCEEDED',
    timestamp: new Date().toISOString()
  }
});

router.get('/characters/:characterId/chat-scenes', chatScenesReadLimiter, AuthMiddleware.requireCharacterAuth, ChatSceneController.listScenes);
router.get('/characters/:characterId/chat-scenes/:sceneId/transcript', chatScenesReadLimiter, AuthMiddleware.requireCharacterAuth, ChatSceneController.downloadTranscript);
router.put('/characters/:characterId/chat-scenes/:sceneId', chatScenesWriteLimiter, AuthMiddleware.requireCharacterAuth, ChatSceneController.updateScene);

// Può costare una chiamata al modello: limite più basso.
const chatScenesSummaryLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: {
    result: false,
    error: 'Troppe richieste, riprova più tardi.',
    code: 'CHAT_SCENES_RATE_LIMIT_EXCEEDED',
    timestamp: new Date().toISOString()
  }
});

router.post('/characters/:characterId/chat-scenes/:sceneId/summary', chatScenesSummaryLimiter, AuthMiddleware.requireCharacterAuth, ChatSceneController.requestSummary);

export default router;
