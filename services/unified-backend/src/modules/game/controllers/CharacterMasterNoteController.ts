import { Request, Response } from 'express';
import { Character } from '@core/character/models/Character';
import { isSheetMaster } from '@core/character/sheet/access';
import { CharacterMasterNote } from '@database/models/CharacterMasterNote';
import { logger } from '../logger';
import { createMasterNoteSchema, updateMasterNoteSchema } from '../utils/masterNoteInput';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';
import { isValidObjectId } from '@shared/utils/validation';

export class CharacterMasterNoteController {
  /**
   * GET /characters/:characterId/master-notes
   * @query category - 'general' | 'damage' (opzionale)
   */
  static async listNotes(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    try {
      const { characterId } = req.params;
      const { category } = req.query;
      const userId = req.user!.userId;

      // characterId must be a plain ObjectId string — reject query objects (e.g. { $ne: null })
      // before it's used as a filter value anywhere below (NoSQL injection guard)
      if (typeof characterId !== 'string' || !isValidObjectId(characterId)) {
        res.status(400).json(errorResponse('ID personaggio non valido', 'INVALID_CHARACTER_ID', undefined, 400, getRequestId(req)));
        return;
      }

      const character = await Character.findById(characterId);
      if (!character) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      const isOwner = character.userId.toString() === userId;
      const isMaster = isSheetMaster(req.character);
      if (!isOwner && !isMaster) {
        res.status(403).json(errorResponse('Accesso negato', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }

      // Wrap in $eq per CodeQL's own guidance: guarantees a query-operator
      // object can never be interpreted as anything but a literal value to match.
      const filter: Record<string, unknown> = { characterId: { $eq: characterId }, deletedAt: null };
      if (category === 'general' || category === 'damage') {
        filter.category = { $eq: category };
      }

      const notes = await CharacterMasterNote.find(filter).sort({ createdAt: -1 }).lean();
      res.json(successResponse({ notes }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error listing master notes:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * POST /characters/:characterId/master-notes
   * Solo master. body: { category, content } + { title, noteDate } oppure { damageType }
   */
  static async createNote(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    try {
      const { characterId } = req.params;
      if (!isSheetMaster(req.character)) {
        res.status(403).json(errorResponse('Solo il master può scrivere note su un personaggio', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }
      if (!isValidObjectId(characterId)) {
        res.status(400).json(errorResponse('ID personaggio non valido', 'INVALID_CHARACTER_ID', undefined, 400, getRequestId(req)));
        return;
      }
      const input = createMasterNoteSchema.safeParse(req.body);
      if (!input.success) {
        res.status(400).json(errorResponse(input.error.issues[0]?.message ?? 'Dati non validi', 'VALIDATION_ERROR', undefined, 400, getRequestId(req)));
        return;
      }
      if (!(await Character.exists({ _id: characterId }))) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      const note = await CharacterMasterNote.create({
        ...input.data,
        characterId,
        authorId: req.character!.characterId,
        authorName: req.character!.characterName || 'Master'
      });

      logger.info('Master note created', { characterId, category: input.data.category, authorId: req.character!.characterId });
      res.status(201).json(successResponse({ note }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error creating master note:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /** PATCH /characters/:characterId/master-notes/:noteId - solo master */
  static async updateNote(req: Request<{ characterId: string; noteId: string }>, res: Response): Promise<void> {
    try {
      const note = await CharacterMasterNoteController.findForMaster(req, res);
      if (!note) return;

      const schema = updateMasterNoteSchema[note.category === 'damage' ? 'damage' : 'general'];
      const input = schema.safeParse(req.body);
      if (!input.success) {
        res.status(400).json(errorResponse(input.error.issues[0]?.message ?? 'Dati non validi', 'VALIDATION_ERROR', undefined, 400, getRequestId(req)));
        return;
      }

      note.set(input.data);
      await note.save();
      logger.info('Master note updated', { noteId: String(note._id), editorId: req.character!.characterId });
      res.json(successResponse({ note }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error updating master note:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /** DELETE /characters/:characterId/master-notes/:noteId - solo master, soft delete */
  static async deleteNote(req: Request<{ characterId: string; noteId: string }>, res: Response): Promise<void> {
    try {
      const note = await CharacterMasterNoteController.findForMaster(req, res);
      if (!note) return;

      note.set({ deletedAt: new Date(), deletedBy: req.character!.characterId });
      await note.save();
      logger.info('Master note deleted', { noteId: String(note._id), editorId: req.character!.characterId });
      res.json(successResponse({ _id: String(note._id) }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error deleting master note:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /** Nota del personaggio indicato, solo per un master; altrimenti risponde lui e torna null */
  private static async findForMaster(req: Request<{ characterId: string; noteId: string }>, res: Response) {
    const { characterId, noteId } = req.params;
    if (!isSheetMaster(req.character)) {
      res.status(403).json(errorResponse('Solo il master può modificare le note', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
      return null;
    }
    const note = isValidObjectId(characterId) && isValidObjectId(noteId)
      ? await CharacterMasterNote.findOne({ _id: noteId, characterId, deletedAt: null })
      : null;
    if (!note) {
      res.status(404).json(errorResponse('Nota non trovata', 'RESOURCE_NOT_FOUND', undefined, 404, getRequestId(req)));
    }
    return note;
  }
}
