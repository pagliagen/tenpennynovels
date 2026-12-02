import { Request, Response } from 'express';
import { Character } from '@core/character/models/Character';
import { isSheetMaster } from '@core/character/sheet/access';
import { CharacterProgression, ICharacterProgression } from '@database/models/CharacterProgression';
import { Skill } from '@database/models/Skill';
import { applySkillPoints, SKILL_CAP, type SkillBreakdownLike } from '@core/character/sheet/skillSpend';
import { isValidObjectId } from '@shared/utils/validation';
import { logger } from '../logger';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';

function calculateSkillBaseValue(skill: any, character: any): number {
  if (typeof skill.baseValue === 'number') {
    return skill.baseValue;
  }
  if (typeof skill.baseValue === 'string') {
    if (skill.baseValue.startsWith('VALUE:')) {
      return Number.parseInt(skill.baseValue.replace('VALUE:', '')) || 0;
    }
    if (skill.baseValue.startsWith('FORMULA:')) {
      const characteristic = skill.baseValue.replace('FORMULA:', '');
      return character.stats?.[characteristic.toLowerCase()] || character.currentStats?.[characteristic.toLowerCase()] || 0;
    }
  }
  return 0;
}

async function getOrCreateProgression(characterId: string): Promise<ICharacterProgression> {
  let progression = await CharacterProgression.findOne({ characterId });
  if (!progression) {
    progression = await CharacterProgression.create({
      characterId,
      availableExperiencePoints: 0,
      availableSkillPoints: 0,
      totalExperienceEarned: 0,
      totalSkillPointsEarned: 0,
      totalExperienceSpent: 0,
      totalSkillPointsSpent: 0,
      statsImproved: [],
      skillsImproved: [],
      milestones: [],
      activityMetrics: {
        daysActive: 0,
        messagesThisWeek: 0,
        sessionsParticipated: 0,
        consecutiveActiveDays: 0,
        longestActiveStreak: 0
      },
      recentSpending: [],
      settings: {
        autoSpendEnabled: false,
        preferredSkillCategories: [],
        spendingNotifications: true
      },
      lastUpdated: new Date()
    });
  }
  return progression;
}

export class CharacterProgressionController {
  /**
   * GET /characters/:characterId/progression
   * Punti esperienza/skill disponibili e storico spese, per il tab Statistiche della scheda.
   */
  static async getProgression(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    try {
      const { characterId } = req.params;
      const userId = req.user!.userId;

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

      const progression = await getOrCreateProgression(characterId);

      // Tutto il catalogo con il valore attuale: serve a cercare e comprare anche abilità mai toccate
      const skills = await Skill.find({ visible: true }).sort({ name: 1 });
      const catalog = skills.map((skill: any) => {
        const id = skill._id.toString();
        const existing = character.skills?.get(id) as any;
        return {
          _id: id,
          name: skill.name,
          value: typeof existing === 'number' ? existing : existing?.total ?? calculateSkillBaseValue(skill, character),
          lockedForPlayer: !!skill.lockedForPlayer
        };
      });

      res.json(successResponse({
        catalog,
        availableExperiencePoints: progression.availableExperiencePoints,
        availableSkillPoints: progression.availableSkillPoints,
        totalExperienceEarned: progression.totalExperienceEarned,
        totalSkillPointsEarned: progression.totalSkillPointsEarned,
        totalExperienceSpent: progression.totalExperienceSpent,
        totalSkillPointsSpent: progression.totalSkillPointsSpent,
        skillsImproved: progression.skillsImproved,
        recentSpending: progression.recentSpending.slice(-20).reverse()
      }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error retrieving character progression:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * POST /characters/:characterId/progression/skills/:skillId/improve
   * Spende px disponibili per aumentare manualPoints di una skill.
   * Le skill lockedForPlayer (es. Occultismo) sono bloccate per i giocatori: crescono solo per mano del master.
   */
  static async improveSkill(req: Request<{ characterId: string; skillId: string }>, res: Response): Promise<void> {
    try {
      const { characterId, skillId } = req.params;
      const points = Number(req.body?.points);
      const userId = req.user!.userId;

      if (!isValidObjectId(characterId) || !isValidObjectId(skillId)) {
        res.status(400).json(errorResponse('Richiesta non valida', 'INVALID_ID', undefined, 400, getRequestId(req)));
        return;
      }

      if (!Number.isInteger(points) || points <= 0 || points > SKILL_CAP) {
        res.status(400).json(errorResponse('Il numero di punti deve essere un intero positivo', 'INVALID_POINTS', undefined, 400, getRequestId(req)));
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

      const skill = await Skill.findById(skillId);
      if (!skill || !skill.visible) {
        res.status(404).json(errorResponse('Abilità non trovata', 'SKILL_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      if (skill.lockedForPlayer && !isMaster) {
        res.status(403).json(errorResponse(
          `"${skill.name}" può essere modificata solo dal master`,
          'SKILL_LOCKED_FOR_PLAYER',
          undefined,
          403,
          getRequestId(req)
        ));
        return;
      }

      await getOrCreateProgression(characterId);

      const baseValue = calculateSkillBaseValue(skill, character);
      const existing = character.skills.get(skillId) as any;
      const current: SkillBreakdownLike = existing && typeof existing === 'object'
        ? (typeof existing.toObject === 'function' ? existing.toObject() : { ...existing })
        : { total: existing ?? baseValue, base: existing ?? baseValue, requiredBonus: 0, manualPoints: 0, occupationBonus: 0, category: skill.category };

      const breakdown = applySkillPoints(current, points);
      if (!breakdown) {
        res.status(400).json(errorResponse(`"${skill.name}" non può superare ${SKILL_CAP}`, 'SKILL_CAP_REACHED', undefined, 400, getRequestId(req)));
        return;
      }

      // I punti si scalano con una sola operazione condizionata: due click non li spendono due volte.
      // Il master può assegnare anche senza punti disponibili (correzioni).
      const charged = await CharacterProgression.findOneAndUpdate(
        { characterId, availableSkillPoints: { $gte: points } },
        { $inc: { availableSkillPoints: -points, totalSkillPointsSpent: points } },
        { new: true }
      );
      if (!charged && !isMaster) {
        res.status(400).json(errorResponse('Punti abilità insufficienti', 'INSUFFICIENT_SKILL_POINTS', undefined, 400, getRequestId(req)));
        return;
      }

      // La skill si scrive solo se nel frattempo non è cambiata
      const path = `skills.${skillId}`;
      const unchanged = existing === undefined
        ? { [path]: { $exists: false } }
        : typeof existing === 'number'
          ? { [path]: existing }
          : { [`${path}.manualPoints`]: current.manualPoints ?? 0 };
      const written = await Character.updateOne({ _id: characterId, ...unchanged }, { $set: { [path]: breakdown } });
      if (written.matchedCount === 0) {
        if (charged) {
          await CharacterProgression.updateOne({ characterId }, { $inc: { availableSkillPoints: points, totalSkillPointsSpent: -points } });
        }
        res.status(409).json(errorResponse('L\'abilità è appena cambiata: riprova', 'SKILL_CONFLICT', undefined, 409, getRequestId(req)));
        return;
      }

      const progression: ICharacterProgression = charged ?? await getOrCreateProgression(characterId);
      const total = breakdown.total ?? 0;

      const improvedEntry = progression.skillsImproved.find((s) => s.skill === skill.name);
      if (improvedEntry) {
        improvedEntry.timesImproved += 1;
        improvedEntry.totalPointsSpent += points;
        improvedEntry.currentValue = total;
        improvedEntry.lastImprovedAt = new Date();
      } else {
        progression.skillsImproved.push({
          skill: skill.name,
          timesImproved: 1,
          totalPointsSpent: points,
          currentValue: total,
          startingValue: baseValue,
          lastImprovedAt: new Date()
        });
      }

      progression.recentSpending.push({
        spentAt: new Date(),
        type: 'skill',
        target: skill.name,
        pointsSpent: points,
        resultValue: total
      });

      progression.lastUpdated = new Date();
      await progression.save();

      logger.info('Skill improved', { characterId, skillId, skillName: skill.name, points, isMaster, by: req.character?.characterId, newTotal: total });

      res.json(successResponse({
        skillId,
        skillName: skill.name,
        breakdown,
        availableSkillPoints: progression.availableSkillPoints
      }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error improving skill:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }

  /**
   * POST /characters/:characterId/progression/grant
   * Solo master: assegna px/punti abilità (premio sessione, correzione, ecc.).
   */
  static async grantPoints(req: Request<{ characterId: string }>, res: Response): Promise<void> {
    try {
      const { characterId } = req.params;
      const isMaster = isSheetMaster(req.character);
      if (!isMaster) {
        res.status(403).json(errorResponse('Solo il master può assegnare punti', 'ACCESS_DENIED', undefined, 403, getRequestId(req)));
        return;
      }

      const experiencePoints = Number(req.body?.experiencePoints) || 0;
      const skillPoints = Number(req.body?.skillPoints) || 0;
      if (experiencePoints <= 0 && skillPoints <= 0) {
        res.status(400).json(errorResponse('Specificare almeno un valore positivo tra experiencePoints e skillPoints', 'INVALID_GRANT', undefined, 400, getRequestId(req)));
        return;
      }

      const character = await Character.findById(characterId);
      if (!character) {
        res.status(404).json(errorResponse('Personaggio non trovato', 'CHARACTER_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }

      const progression = await getOrCreateProgression(characterId);
      progression.availableExperiencePoints += experiencePoints;
      progression.totalExperienceEarned += experiencePoints;
      progression.availableSkillPoints += skillPoints;
      progression.totalSkillPointsEarned += skillPoints;
      progression.lastUpdated = new Date();
      await progression.save();

      logger.info('Progression points granted', { characterId, experiencePoints, skillPoints, grantedBy: req.character?.characterId });

      res.json(successResponse({
        availableExperiencePoints: progression.availableExperiencePoints,
        availableSkillPoints: progression.availableSkillPoints
      }, undefined, getRequestId(req)));
    } catch (error: unknown) {
      logger.error('Error granting progression points:', error);
      res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
    }
  }
}
