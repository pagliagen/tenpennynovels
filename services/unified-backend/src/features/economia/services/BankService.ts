import mongoose from 'mongoose';
import { Character } from '@core/character/models/Character';
import { OffGameChatService } from '@features/offGameMessages/api';
import { getSocketIO } from '@modules/game/websocket/socketInstance';
import { logger } from '@modules/game/logger';
import { CharacterFinances } from '../models/CharacterFinances';
import { FinancialTransaction } from '../models/FinancialTransaction';

export const FINANCES_UPDATED_EVENT = 'character_finances_updated';
export const MAX_TRANSFER = 1_000_000;
export const NOTE_MAX_LENGTH = 140;

export class BankError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number
  ) {
    super(message);
  }
}

type Oid = mongoose.Types.ObjectId;

const fullName = (c: { name?: string; surname?: string }): string => [c.name, c.surname].filter(Boolean).join(' ');

/** Importo come lo mostra il gioco: penny interi */
export const formatPenny = (amount: number): string => `${amount} penny`;

export interface WalletSummary {
  cash: number;
  bankDeposit: number;
  socialClass: string;
  creditLine: { maxWeekly: number; currentAvailable: number; nextResetDate?: Date };
}

export class BankService {
  static async getWallet(characterId: Oid): Promise<WalletSummary | null> {
    const f = await CharacterFinances.findOne({ characterId }).lean();
    if (!f) return null;
    return {
      cash: f.cash,
      bankDeposit: f.bankDeposit,
      socialClass: f.socialClass,
      creditLine: { maxWeekly: f.creditLine.maxWeekly, currentAvailable: f.creditLine.currentAvailable, nextResetDate: f.creditLine.nextResetDate }
    };
  }

  /**
   * Bonifico fra due personaggi: dal deposito del mittente al deposito del destinatario (i contanti non si
   * muovono: non esiste ancora un modo di prelevarli o depositarli).
   *
   * Niente transazioni Mongo (il Mongo locale è standalone): l'addebito è un `findOneAndUpdate` condizionato
   * (`bankDeposit >= importo`), quindi due richieste in parallelo non possono spendere due volte lo stesso saldo.
   * Se l'accredito fallisce l'addebito si restituisce.
   */
  static async transfer(params: { fromId: Oid; toId: Oid; amount: number; note?: string }): Promise<WalletSummary> {
    const { fromId, toId } = params;
    const amount = params.amount;
    const note = params.note?.trim().slice(0, NOTE_MAX_LENGTH) || undefined;

    if (!Number.isInteger(amount) || amount < 1) throw new BankError('Indica un importo intero di almeno 1 penny', 'INVALID_AMOUNT', 400);
    if (amount > MAX_TRANSFER) throw new BankError(`L'importo massimo per un bonifico è ${formatPenny(MAX_TRANSFER)}`, 'AMOUNT_TOO_HIGH', 400);
    if (fromId.equals(toId)) throw new BankError('Non puoi inviare denaro a te stesso', 'SELF_TRANSFER', 400);

    const [sender, recipient] = await Promise.all([
      Character.findById(fromId).select('name surname playerStatus').lean(),
      Character.findById(toId).select('name surname playerStatus').lean()
    ]);
    if (!sender || sender.playerStatus !== 'approved') throw new BankError('Solo un personaggio approvato può usare la banca', 'CHARACTER_NOT_APPROVED', 403);
    if (!recipient) throw new BankError('Destinatario non trovato', 'RECIPIENT_NOT_FOUND', 404);
    if (recipient.playerStatus !== 'approved') throw new BankError('Il destinatario non ha un conto in banca', 'RECIPIENT_NOT_ELIGIBLE', 400);
    if (!(await CharacterFinances.exists({ characterId: toId }))) {
      throw new BankError('Il destinatario non ha un conto in banca', 'RECIPIENT_NOT_ELIGIBLE', 400);
    }

    const debited = await CharacterFinances.findOneAndUpdate(
      { characterId: fromId, bankDeposit: { $gte: amount } },
      { $inc: { bankDeposit: -amount }, $set: { lastCalculated: new Date() } },
      { new: true }
    );
    if (!debited) {
      const exists = await CharacterFinances.exists({ characterId: fromId });
      if (!exists) throw new BankError('Non hai un conto in banca', 'FINANCES_NOT_FOUND', 404);
      throw new BankError('Saldo del deposito insufficiente', 'INSUFFICIENT_FUNDS', 400);
    }

    try {
      const credited = await CharacterFinances.updateOne(
        { characterId: toId },
        { $inc: { bankDeposit: amount }, $set: { lastCalculated: new Date() } }
      );
      if (credited.matchedCount === 0) throw new Error('conto del destinatario scomparso');
    } catch (error: unknown) {
      await CharacterFinances.updateOne({ characterId: fromId }, { $inc: { bankDeposit: amount } });
      logger.error('Bonifico annullato: accredito fallito, importo restituito', { error, fromId: fromId.toString(), toId: toId.toString(), amount });
      throw new BankError('Impossibile completare il bonifico, riprova', 'TRANSFER_FAILED', 500);
    }

    const transferId = new mongoose.Types.ObjectId();
    const senderName = fullName(sender);
    const recipientName = fullName(recipient);
    try {
      await FinancialTransaction.insertMany([
        { characterId: fromId, kind: 'transfer_out', amount, counterpartyId: toId, counterpartyName: recipientName, note, transferId },
        { characterId: toId, kind: 'transfer_in', amount, counterpartyId: fromId, counterpartyName: senderName, note, transferId }
      ]);
    } catch (error: unknown) {
      // I soldi si sono già mossi: il registro mancante va segnalato, non annulla il bonifico
      logger.error('Bonifico eseguito ma non registrato', { error, transferId: transferId.toString(), amount });
    }

    void OffGameChatService.notifyDirect({
      fromCharacterId: fromId.toString(),
      toCharacterId: toId.toString(),
      content: `${senderName} ha inviato a ${recipientName}: ${formatPenny(amount)}${note ? ` — «${note}»` : ''}.`
    });
    getSocketIO()?.to(`character_${toId.toString()}`).emit(FINANCES_UPDATED_EVENT, { characterId: toId.toString() });

    return {
      cash: debited.cash,
      bankDeposit: debited.bankDeposit,
      socialClass: debited.socialClass,
      creditLine: { maxWeekly: debited.creditLine.maxWeekly, currentAvailable: debited.creditLine.currentAvailable }
    };
  }

  /**
   * Versamento (contanti → deposito) o prelievo (deposito → contanti) sul PROPRIO conto. Nessun limite oltre al saldo
   * (scelta di gioco, 2026-12-20). La rendita settimanale non c'entra: si spende solo al Mercato.
   * L'addebito è un `findOneAndUpdate` condizionato che sposta i due saldi nello stesso documento, quindi è atomico.
   */
  static async moveFunds(params: { characterId: Oid; direction: 'deposit' | 'withdraw'; amount: number }): Promise<WalletSummary> {
    const { characterId, direction, amount } = params;
    if (!Number.isInteger(amount) || amount < 1) throw new BankError('Indica un importo intero di almeno 1 penny', 'INVALID_AMOUNT', 400);
    if (amount > MAX_TRANSFER) throw new BankError(`L'importo massimo per operazione è ${formatPenny(MAX_TRANSFER)}`, 'AMOUNT_TOO_HIGH', 400);

    const character = await Character.findById(characterId).select('playerStatus').lean();
    if (!character || character.playerStatus !== 'approved') throw new BankError('Solo un personaggio approvato può usare la banca', 'CHARACTER_NOT_APPROVED', 403);

    const from = direction === 'deposit' ? 'cash' : 'bankDeposit';
    const to = direction === 'deposit' ? 'bankDeposit' : 'cash';
    const updated = await CharacterFinances.findOneAndUpdate(
      { characterId, [from]: { $gte: amount } },
      { $inc: { [from]: -amount, [to]: amount }, $set: { lastCalculated: new Date() } },
      { new: true }
    );
    if (!updated) {
      if (!(await CharacterFinances.exists({ characterId }))) throw new BankError('Non hai un conto in banca', 'FINANCES_NOT_FOUND', 404);
      throw new BankError(direction === 'deposit' ? 'Contanti insufficienti' : 'Saldo del deposito insufficiente', 'INSUFFICIENT_FUNDS', 400);
    }

    try {
      await FinancialTransaction.create({ characterId, kind: direction === 'deposit' ? 'deposit' : 'withdrawal', amount });
    } catch (error: unknown) {
      logger.error('Versamento/prelievo eseguito ma non registrato', { error, characterId: characterId.toString(), amount });
    }

    return {
      cash: updated.cash,
      bankDeposit: updated.bankDeposit,
      socialClass: updated.socialClass,
      creditLine: { maxWeekly: updated.creditLine.maxWeekly, currentAvailable: updated.creditLine.currentAvailable }
    };
  }

  static async listTransactions(characterId: Oid, page: number, limit: number) {
    const query = { characterId };
    const [total, rows] = await Promise.all([
      FinancialTransaction.countDocuments(query),
      FinancialTransaction.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
    ]);
    return { total, rows };
  }

  /** Riga di registro per un acquisto: non solleva mai, il registro non deve far fallire la spesa */
  static async recordPurchase(characterId: string, amount: number, paymentMethod: 'cash' | 'credit', description: string): Promise<void> {
    try {
      await FinancialTransaction.create({ characterId, kind: 'purchase', amount, paymentMethod, description: description.slice(0, 200) });
    } catch (error: unknown) {
      logger.error('Acquisto non registrato nel registro delle transazioni', { error, characterId, amount });
    }
  }
}
