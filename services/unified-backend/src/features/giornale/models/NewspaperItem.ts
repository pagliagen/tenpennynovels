import mongoose, { Schema, model, Document } from 'mongoose';

/**
 * Notizia del giornale di Londra: una riga di testo con una finestra di validità.
 *
 * Le date sono REALI (la «data di gioco» è la data reale con anno fisso, vedi `DateDisplay` del gioco).
 * `endsAt` assente = la notizia resta finché non la si toglie a mano dal gestionale.
 */
export const NEWSPAPER_TEXT_MAX = 500;

export interface INewspaperItem extends Document {
  text: string;
  startsAt: Date;
  endsAt?: Date | null;
  createdBy?: string;
  lastModifiedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const NewspaperItemSchema = new Schema<INewspaperItem>({
  text: { type: String, required: true, trim: true, maxlength: NEWSPAPER_TEXT_MAX },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, default: null },
  createdBy: String,
  lastModifiedBy: String,
}, {
  timestamps: true,
  collection: 'newspaper_items',
});

NewspaperItemSchema.index({ startsAt: -1 });
NewspaperItemSchema.index({ endsAt: 1 });

export const NewspaperItem = mongoose.models.NewspaperItem ||
  model<INewspaperItem>('NewspaperItem', NewspaperItemSchema);

export default NewspaperItem;
