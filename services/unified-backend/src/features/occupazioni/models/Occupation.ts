import mongoose, { Schema, model, Document } from 'mongoose';
import { softDeletePlugin, SoftDeleteMethods } from '@database/plugins/softDeletePlugin';
import { SKILL_GROUPS, SkillGroup } from '../utils/occupationSlots';

export enum OccupationCategory {
  AVVENTURIERI = 'avventurieri',
  ARTI_CREATIVE = 'arti_creative',
  ARTISTI_SPETTACOLO = 'artisti_spettacolo',
  SPORT = 'sport',
  AFFARI = 'affari',
  RELIGIOSI = 'religiosi',
  CRIMINALI = 'criminali',
  GIORNALISMO = 'giornalismo',
  LAVORO_RURALE = 'lavoro_rurale',
  LAVORO_URBANO = 'lavoro_urbano',
  TUTORI_ORDINE = 'tutori_ordine',
  PROFESSIONE_LEGALE = 'professione_legale',
  OPERATORI_SANITARI = 'operatori_sanitari',
  SALUTE_MENTALE = 'salute_mentale',
  FORZE_ARMATE = 'forze_armate',
  POLITICA = 'politica',
  STUDIOSI = 'studiosi',
  PROFESSIONI_VARIE = 'professioni_varie'
}

export interface IOccupation extends Document, SoftDeleteMethods {
  // Basic info
  name: string;
  description: string;
  descriptionHtml?: string;

  // Category for organization (from esperienze_pregresse.txt - 18 categories)
  category: OccupationCategory;

  // Display information
  contacts: string; // e.g., "altri medici, alta società, polizia locale"
  earnings: string; // e.g., "Lower Middle Class - Alta Borghesia"

  // Skills system - slot-based: each slot has 1+ options (1 = fixed, N = player picks one)
  // Con `group` le opzioni si ricavano a runtime (utils/occupationSlots.ts)
  requiredSkillSlots?: Array<{
    options: Schema.Types.ObjectId[];
    group?: SkillGroup;
  }>;
  bonusSkills?: Array<{
    skillId: Schema.Types.ObjectId;
    bonusValue: number;
  }>;

  // Display image
  image?: string; // Path to occupation image (e.g., /images/occupations/medico.png)

  // Availability
  isActive: boolean; // Can be selected by players

  // Management
  createdBy: Schema.Types.ObjectId;

  // Timestamps
  createdAt: Date;
  updatedAt: Date;
}

const OccupationSchema = new Schema<IOccupation>({
  // Basic info
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000
  },
  // Stesso testo con stili, già sanificato (`core/location/utils/locationRichText.ts`); assente = vale `description`.
  descriptionHtml: {
    type: String,
    trim: true,
    maxlength: 10000
  },

  // Category (from esperienze_pregresse.txt - 18 categories)
  category: {
    type: String,
    required: true,
    enum: Object.values(OccupationCategory)
  },

  // Display information
  contacts: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  earnings: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },

  // Skills system - slot-based with ObjectId refs
  requiredSkillSlots: {
    type: [{
      options: [{ type: Schema.Types.ObjectId, ref: 'Skill' }],
      group: { type: String, enum: SKILL_GROUPS }
    }],
    validate: {
      validator: (slots: Array<{ options?: unknown[]; group?: string }>) =>
        slots.every((slot) => Boolean(slot.group) || (slot.options?.length ?? 0) > 0),
      message: 'Ogni abilità richiesta deve avere almeno un\'opzione o un sottogruppo'
    }
  },
  bonusSkills: [{
    skillId: { type: Schema.Types.ObjectId, ref: 'Skill', required: true },
    bonusValue: { type: Number, required: true, min: 0 }
  }],

  // Display image
  image: {
    type: String,
    trim: true,
    maxlength: 500,
    default: null
  },

  // Availability
  isActive: {
    type: Boolean,
    default: true
  },

  // Management
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true,
  collection: 'occupations'
});

// Indexes
// name already has unique constraint
OccupationSchema.index({ category: 1, isActive: 1 });

// Methods
// No prerequisite checking method needed - occupations are freely selectable

OccupationSchema.plugin(softDeletePlugin, { uniqueKeys: ['name'], deletedByField: 'Character' });

export const Occupation = mongoose.models.Occupation || model<IOccupation>('Occupation', OccupationSchema);
