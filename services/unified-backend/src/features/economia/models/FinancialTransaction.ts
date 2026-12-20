import mongoose, { Document, Schema } from 'mongoose';

export const TRANSACTION_KINDS = ['transfer_in', 'transfer_out', 'purchase', 'deposit', 'withdrawal'] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

/**
 * Una riga del registro delle transazioni di un personaggio (importi in penny, sempre positivi:
 * il verso lo dice `kind`). Un trasferimento produce DUE righe, una per parte, con lo stesso `transferId`.
 * Il registro non si modifica né si cancella: è la sola traccia di dove sono andati i soldi.
 */
export interface IFinancialTransaction extends Document {
  characterId: mongoose.Types.ObjectId;
  kind: TransactionKind;
  amount: number;
  /** Solo per `purchase`: `cash` = contanti/deposito, `credit` = rendita settimanale */
  paymentMethod?: 'cash' | 'credit';
  counterpartyId?: mongoose.Types.ObjectId;
  /** Nome della controparte al momento dell'operazione (resta leggibile anche se il personaggio cambia) */
  counterpartyName?: string;
  /** Per un acquisto, cosa è stato comprato */
  description?: string;
  /** Messaggio facoltativo di chi invia */
  note?: string;
  transferId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const FinancialTransactionSchema = new Schema<IFinancialTransaction>(
  {
    characterId: { type: Schema.Types.ObjectId, ref: 'Character', required: true },
    kind: { type: String, enum: TRANSACTION_KINDS, required: true },
    amount: { type: Number, required: true, min: 1 },
    paymentMethod: { type: String, enum: ['cash', 'credit'] },
    counterpartyId: { type: Schema.Types.ObjectId, ref: 'Character' },
    counterpartyName: { type: String, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 200 },
    note: { type: String, trim: true, maxlength: 140 },
    transferId: { type: Schema.Types.ObjectId }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'financial_transactions' }
);

FinancialTransactionSchema.index({ characterId: 1, createdAt: -1 });

export const FinancialTransaction =
  mongoose.models.FinancialTransaction || mongoose.model<IFinancialTransaction>('FinancialTransaction', FinancialTransactionSchema);
