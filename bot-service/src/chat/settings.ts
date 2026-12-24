import { z } from 'zod';
import type { Store } from '../db';
import { DEFAULT_PIPELINE, type PipelineOptions } from '../bot/responder';
import type { Settings } from './types';

const pipelineSchema = z.object({
  impression: z.boolean(),
  maxRewrites: z.number().int().min(0).max(3),
});

export const settingsInputSchema = z.object({
  /** null = il modello del .env. */
  model: z.string().trim().min(1).max(100).nullable(),
  pipeline: pipelineSchema,
  weatherEnabled: z.boolean(),
});

export const DEFAULT_SETTINGS: Omit<Settings, '_id'> = { model: null, pipeline: DEFAULT_PIPELINE, weatherEnabled: true };

export class SettingsRepo {
  constructor(private readonly store: Store) {}

  async get(): Promise<Settings> {
    const stored = await this.store.settings.findOne({ _id: 'main' });
    // Un campo aggiunto in futuro non rompe le impostazioni già salvate: si parte dai default.
    return { ...DEFAULT_SETTINGS, ...(stored ?? {}), pipeline: { impression: stored?.pipeline?.impression ?? DEFAULT_PIPELINE.impression, maxRewrites: stored?.pipeline?.maxRewrites ?? DEFAULT_PIPELINE.maxRewrites }, _id: 'main' };
  }

  async update(input: unknown): Promise<Settings> {
    const r = settingsInputSchema.safeParse(input);
    if (!r.success) throw Object.assign(new Error('Impostazioni non valide'), { status: 400, details: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    const next: Settings = { _id: 'main', ...r.data };
    await this.store.settings.replaceOne({ _id: 'main' }, next, { upsert: true });
    return next;
  }
}

export type { PipelineOptions };
