import mongoose, { Schema, model, Document } from 'mongoose';

/**
 * Copia personale, editabile, di una ChatScene chiusa: creata da
 * ChatSceneService.closeScene() per ogni personaggio partecipante, una per
 * scena. Indipendente dalle copie degli altri personaggi anche se derivano
 * dalla stessa conversazione (stesso sourceSceneId) - titolo e riassunto
 * sono privati al personaggio proprietario.
 */
export interface ICharacterChatScene extends Document {
  characterId: string;
  sourceSceneId: string; // _id (stringa) della ChatScene "ancora" che ha originato la fork
  locationId: string;
  locationName?: string;
  title: string;
  summary?: string;
  startedAt: Date;
  closedAt: Date;
  /** Quando titolo e riassunto sono stati scritti dall'AI. */
  summaryGeneratedAt?: Date;
  /** Quando il giocatore ha modificato la propria copia: da allora l'AI non la tocca. */
  editedAt?: Date;
  /** Il giocatore ha scritto (o svuotato) il riassunto: da allora l'AI non lo riempie più. */
  summaryEditedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CharacterChatSceneSchema = new Schema<ICharacterChatScene>({
  characterId: {
    type: String,
    required: true
  },
  sourceSceneId: {
    type: String,
    required: true
  },
  locationId: {
    type: String,
    required: true
  },
  locationName: {
    type: String,
    required: false
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 150
  },
  summary: {
    type: String,
    required: false,
    trim: true,
    maxlength: 10000
  },
  startedAt: {
    type: Date,
    required: true
  },
  closedAt: {
    type: Date,
    required: true
  },
  summaryGeneratedAt: Date,
  editedAt: Date,
  summaryEditedAt: Date
}, {
  timestamps: true,
  collection: 'character_chat_scenes'
});

CharacterChatSceneSchema.index({ characterId: 1, startedAt: -1 });
CharacterChatSceneSchema.index({ sourceSceneId: 1 });

export const CharacterChatScene = mongoose.models.CharacterChatScene ||
  model<ICharacterChatScene>('CharacterChatScene', CharacterChatSceneSchema);

export default CharacterChatScene;
