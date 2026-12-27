import mongoose, { Schema, Document } from 'mongoose';

/**
 * OffGameChat: chat OFF-GAME fra giocatori, dirette e di gruppo.
 */
export interface IOffGameChat extends Document {
  type: 'direct' | 'group';
  name?: string; // Solo per gruppi
  avatar?: string; // Solo per gruppi: foto caricata sulla CDN (`PATCH /offgame-chats/:id/avatar`)
  participants: mongoose.Types.ObjectId[]; // Array di character IDs
  admins: mongoose.Types.ObjectId[]; // Solo per gruppi - character IDs con ruolo admin
  createdBy: mongoose.Types.ObjectId; // Character ID del creatore
  createdAt: Date;
  lastMessage?: mongoose.Types.ObjectId; // Reference al ultimo messaggio
  lastActivity: Date;
  isActive: boolean; // Per soft delete
  messageRetentionDays: number; // Default 30, configurabile per chat
}

const OffGameChatSchema = new Schema<IOffGameChat>({
  type: {
    type: String,
    enum: ['direct', 'group'],
    required: true
  },
  name: {
    type: String,
    required: function(this: IOffGameChat) {
      return this.type === 'group';
    },
    maxlength: 100,
    trim: true
  },
  avatar: {
    type: String,
    trim: true,
    maxlength: 500
  },
  participants: [{
    type: Schema.Types.ObjectId,
    ref: 'Character',
    required: true
  }],
  admins: [{
    type: Schema.Types.ObjectId,
    ref: 'Character'
  }],
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'Character',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  lastMessage: {
    type: Schema.Types.ObjectId,
    ref: 'OffGameChatMessage'
  },
  lastActivity: {
    type: Date,
    default: Date.now
  },
  isActive: {
    type: Boolean,
    default: true
  },
  messageRetentionDays: {
    type: Number,
    default: 30,
    min: 1,
    max: 365
  }
}, {
  timestamps: true,
  collection: 'offgame_chats'
});

// Index for efficient queries
OffGameChatSchema.index({ participants: 1, isActive: 1 });
OffGameChatSchema.index({ type: 1, isActive: 1 });
OffGameChatSchema.index({ lastActivity: -1 });

// Virtual per contare partecipanti
OffGameChatSchema.virtual('participantCount').get(function(this: IOffGameChat) {
  return this.participants.length;
});

// Metodo per verificare se un character è admin
OffGameChatSchema.methods.isAdmin = function(this: IOffGameChat, characterId: mongoose.Types.ObjectId) {
  return this.admins.some(adminId => adminId.equals(characterId));
};

// Metodo per verificare se un character è partecipante
OffGameChatSchema.methods.isParticipant = function(this: IOffGameChat, characterId: mongoose.Types.ObjectId) {
  return this.participants.some(participantId => participantId.equals(characterId));
};

export const OffGameChat = mongoose.models.OffGameChat || mongoose.model<IOffGameChat>('OffGameChat', OffGameChatSchema);
