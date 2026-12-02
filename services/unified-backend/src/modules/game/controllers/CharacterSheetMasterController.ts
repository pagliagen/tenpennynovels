import { Request, Response } from 'express';
import { Types } from 'mongoose';
import type { z } from 'zod';

import { Character } from '@core/character/models/Character';
import { isSheetMaster } from '@core/character/sheet/access';
import {
  anagraphicSchema,
  experienceSchema,
  planStats,
  privateSchema,
  progressionSchema,
  setSkillValue,
  skillValueSchema,
  statsSchema,
  toFieldUpdate,
  type FieldUpdate,
  type StatsSource
} from '@core/character/sheet/masterEdit';
import { calculateSkillBaseValue, type SkillBreakdownLike } from '@core/character/sheet/skillSpend';
import { CharacterProgression } from '@database/models/CharacterProgression';
import { Skill } from '@database/models/Skill';
import { calculateAllDerivedStats, getCharacterCreationConfig, type CharacterStats } from '@shared/services/CharacterCreationConfigService';
import { successResponse, errorResponse, getRequestId } from '@shared/utils/apiResponse';

import { logger } from '../logger';
import { getOrCreateProgression } from './CharacterProgressionController';

type Params = { characterId: string; skillId: string };

class EditError extends Error {
  constructor(message: string, readonly status = 400, readonly code = 'VALIDATION_ERROR') {
    super(message);
  }
}

/**
 * Cornice comune: solo un master approvato, input validato, scrittura mirata
 * (niente `save()`: l'hook ricalcolerebbe le derivate e la SAN) e traccia di chi
 * ha cambiato cosa.
 */
function masterEdit<S extends z.ZodType>(
  block: string,
  schema: S,
  apply: (characterId: string, input: z.infer<S>, params: Params) => Promise<unknown>
) {
  return async (req: Request, res: Response): Promise<void> => {
    const params = req.params as Params;
    const { characterId } = params;
    try {
      if (!isSheetMaster(req.character)) throw new EditError('Solo un master può modificare questi dati', 403, 'ACCESS_DENIED');
      if (!Types.ObjectId.isValid(characterId) || !(await Character.exists({ _id: characterId }))) {
        throw new EditError('Personaggio non trovato', 404, 'CHARACTER_NOT_FOUND');
      }
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) throw new EditError(parsed.error.issues[0]!.message);

      await apply(characterId, parsed.data, params);

      logger.info('Sheet edited by master', {
        block,
        characterId,
        fields: Object.keys(parsed.data as object),
        byUserId: req.user!.userId,
        byCharacterId: req.character?.characterId
      });
      res.status(200).json(successResponse({}, 'Scheda aggiornata', getRequestId(req)));
    } catch (error: unknown) {
      if (error instanceof EditError) {
        res.status(error.status).json(errorResponse(error.message, error.code, undefined, error.status, getRequestId(req)));
        return;
      }
      logger.error('Error editing character sheet:', { block, characterId, error });
      res.status(500).json(errorResponse('Impossibile salvare la modifica', 'SHEET_EDIT_ERROR', undefined, 500, getRequestId(req)));
    }
  };
}

async function writeFields(characterId: string, update: FieldUpdate): Promise<void> {
  const changes = Object.fromEntries(Object.entries(update).filter(([, fields]) => Object.keys(fields).length));
  if (Object.keys(changes).length) await Character.updateOne({ _id: characterId }, changes, { runValidators: true });
}

export const CharacterSheetMasterController = {
  anagraphic: masterEdit('anagraphic', anagraphicSchema, (id, input) => writeFields(id, toFieldUpdate(input))),

  privateBackground: masterEdit('private', privateSchema, (id, input) => writeFields(id, toFieldUpdate(input))),

  experience: masterEdit('experience', experienceSchema, (id, input) => writeFields(id, toFieldUpdate(input, 'sheetOverrides.'))),

  stats: masterEdit('stats', statsSchema, async (id, input) => {
    const character = await Character.findById(id).select('stats derived combat').lean<StatsSource>();
    const config = await getCharacterCreationConfig().loadConfig();
    const plan = planStats(character!, input, (stats) => ({ ...calculateAllDerivedStats(stats as unknown as CharacterStats, config) }));
    if ('error' in plan) throw new EditError(plan.error);
    await writeFields(id, { $set: plan.set, $unset: {} });
  }),

  skill: masterEdit('skill', skillValueSchema, async (id, { value }, { skillId }) => {
    const skill = Types.ObjectId.isValid(skillId) ? await Skill.findById(skillId) : null;
    if (!skill) throw new EditError('Abilità non trovata', 404, 'SKILL_NOT_FOUND');
    const character = await Character.findById(id).select('skills stats');
    const existing = character!.skills?.get(skillId) as unknown;
    let current: SkillBreakdownLike;
    if (existing && typeof existing === 'object') current = { ...(existing as SkillBreakdownLike) };
    else {
      const base = typeof existing === 'number' ? existing : calculateSkillBaseValue(skill, character!);
      current = { base, requiredBonus: 0, manualPoints: 0, occupationBonus: 0, category: skill.category };
    }
    await writeFields(id, { $set: { [`skills.${skillId}`]: setSkillValue(current, value) }, $unset: {} });
  }),

  progression: masterEdit('progression', progressionSchema, async (id, { available, spent }) => {
    await getOrCreateProgression(id);
    await CharacterProgression.updateOne(
      { characterId: id },
      { $set: { availableSkillPoints: available, totalSkillPointsSpent: spent, totalSkillPointsEarned: available + spent, lastUpdated: new Date() } }
    );
  })
};
