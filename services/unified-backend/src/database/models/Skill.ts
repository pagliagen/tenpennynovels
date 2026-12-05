import { Schema, model, models, Document } from 'mongoose';
import { softDeletePlugin, SoftDeleteMethods } from '../plugins/softDeletePlugin';

export interface ISkill extends Document, SoftDeleteMethods {
  name: string;
  baseValue: string | number; // Flexible: number, "VALUE:XX", or "FORMULA:CHAR[/N]"
  category: 'general' | 'combat' | 'knowledge' | 'social' | 'technical' | 'special' | 'criminal' | 'physical' | 'artistic' | 'financial' | 'occult';
  description: string;
  visible: boolean;
  defaultSkill: boolean;  // True se è una skill base per tutti i personaggi
  // NEW: Support for placeholder skills (e.g., "Lingua")
  isPlaceholder: boolean; // True for skills like "Lingua" that become dynamic skills
  placeholderType?: string; // Type of placeholder: "lingua", "arte", etc.
  predefinedValues?: string[]; // Lista valori predefiniti per placeholder skills (es: Francese, Tedesco...)
  // NEW: Academic skills that cannot be rolled without points
  canRollWithoutPoints: boolean; // False for academic skills with 00 base value
  // Skill governata solo dal master (es. Occultismo/Mythos: non si acquista con px, cresce solo in gioco)
  lockedForPlayer: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const SKILL_CATEGORY_LABELS: Record<string, string> = {
  general: 'Generale',
  combat: 'Combattimento',
  knowledge: 'Conoscenza',
  social: 'Sociale',
  technical: 'Tecnico',
  special: 'Speciale',
  criminal: 'Criminale',
  physical: 'Fisico',
  artistic: 'Artistico',
  financial: 'Finanziario',
  occult: 'Occulto'
};

const skillSchema = new Schema<ISkill>({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  baseValue: {
    type: Schema.Types.Mixed, // Supports both Number and String
    required: true,
    validate: {
      validator: function(v: any) {
        // Accept numbers
        if (typeof v === 'number') {
          return v >= 0 && v <= 100;
        }
        // Accept VALUE:XX format
        if (typeof v === 'string' && v.startsWith('VALUE:')) {
          const num = Number.parseInt(v.replace('VALUE:', ''));
          return !Number.isNaN(num) && num >= 0 && num <= 100;
        }
        // Accept FORMULA:CHAR and FORMULA:CHAR/N (vedi core/character/sheet/baseValue.ts)
        if (typeof v === 'string' && v.startsWith('FORMULA:')) {
          return /^FORMULA:(STR|DEX|INT|CON|APP|POW|SIZ|EDU)(\/[2-9])?$/.test(v);
        }
        return false;
      },
      message: 'baseValue must be a number (0-100), "VALUE:XX", or "FORMULA:CHAR[/N]"'
    },
    default: 0
  },
  category: {
    type: String,
    enum: ['general', 'combat', 'knowledge', 'social', 'technical', 'special', 'criminal', 'physical', 'artistic', 'financial', 'occult'],
    required: true,
    default: 'general'
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  visible: {
    type: Boolean,
    default: true
  },
  defaultSkill: {
    type: Boolean,
    default: true  // Default: tutte le skills sono di base
  },
  // NEW: Placeholder skill support
  isPlaceholder: {
    type: Boolean,
    default: false
  },
  placeholderType: {
    type: String,
    required: false,
    trim: true
  },
  predefinedValues: {
    type: [String],
    required: false,
    default: [],
    validate: {
      validator: function(this: any, v: any) {
        // Solo se isPlaceholder = true
        if (!this.isPlaceholder && v && v.length > 0) {
          return false; // Non permettere predefinedValues se non è placeholder
        }
        // No duplicati
        if (v && new Set(v).size !== v.length) {
          return false;
        }
        return true;
      },
      message: 'predefinedValues può essere usato solo per placeholder skills e non deve contenere duplicati'
    }
  },
  // NEW: Academic skill rolling restriction
  canRollWithoutPoints: {
    type: Boolean,
    default: true
  },
  lockedForPlayer: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true,
  collection: 'skills'
});

// Indexes per performance
skillSchema.index({ visible: 1, name: 1 });
skillSchema.index({ category: 1, name: 1 });

// Virtual per l'ID come stringa
skillSchema.virtual('id').get(function(this: ISkill) {
  return this._id.toString();
});

skillSchema.virtual('categoryLabel').get(function(this: ISkill) {
  return SKILL_CATEGORY_LABELS[this.category] || this.category;
});

// Assicurati che i virtual siano inclusi nel JSON
skillSchema.set('toJSON', {
  virtuals: true,
  transform: function(_doc, ret) {
    const out = { ...ret } as Record<string, unknown>;
    delete out._id;
    delete out.__v;
    return out;
  }
});

skillSchema.plugin(softDeletePlugin, {
  uniqueKeys: ['name'],
  deletedByField: 'Character'
});

export const Skill = models.Skill || model<ISkill>('Skill', skillSchema);