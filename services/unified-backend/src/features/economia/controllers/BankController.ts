import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { logger } from '@modules/game/logger';
import { successResponse, errorResponse, listResponse, getRequestId } from '@shared/utils/apiResponse';
import { BankError, BankService } from '../services/BankService';

const asId = (value: unknown): mongoose.Types.ObjectId | null =>
  typeof value === 'string' && mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(value) : null;

function fail(req: Request, res: Response, error: unknown, what: string): void {
  if (error instanceof BankError) {
    res.status(error.status).json(errorResponse(error.message, error.code, undefined, error.status, getRequestId(req)));
    return;
  }
  logger.error(`Bank ${what} error:`, error);
  res.status(500).json(errorResponse('Errore interno del server', 'INTERNAL_SERVER_ERROR', undefined, 500, getRequestId(req)));
}

/** Banca: saldo, bonifici fra personaggi, registro delle transazioni. Sempre sul personaggio della sessione. */
export class BankController {
  /** GET /game/economy/bank */
  static async getWallet(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      if (!me) {
        res.status(400).json(errorResponse('Selezione del personaggio richiesta', 'CHARACTER_REQUIRED', undefined, 400, getRequestId(req)));
        return;
      }
      const wallet = await BankService.getWallet(me);
      if (!wallet) {
        res.status(404).json(errorResponse('Non hai un conto in banca', 'FINANCES_NOT_FOUND', undefined, 404, getRequestId(req)));
        return;
      }
      res.json(successResponse(wallet, undefined, getRequestId(req)));
    } catch (error) {
      fail(req, res, error, 'wallet');
    }
  }

  /** POST /game/economy/bank/transfer  { toCharacterId, amount, note? } */
  static async transfer(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      const body = (req.body ?? {}) as { toCharacterId?: unknown; amount?: unknown; note?: unknown };
      const to = asId(body.toCharacterId);
      if (!me || !to) {
        res.status(400).json(errorResponse('Destinatario non valido', 'RECIPIENT_REQUIRED', undefined, 400, getRequestId(req)));
        return;
      }
      if (typeof body.amount !== 'number') {
        res.status(400).json(errorResponse('Indica un importo', 'INVALID_AMOUNT', undefined, 400, getRequestId(req)));
        return;
      }
      const note = typeof body.note === 'string' ? body.note : undefined;
      const wallet = await BankService.transfer({ fromId: me, toId: to, amount: body.amount, ...(note !== undefined ? { note } : {}) });
      res.json(successResponse(wallet, 'Bonifico eseguito', getRequestId(req)));
    } catch (error) {
      fail(req, res, error, 'transfer');
    }
  }

  /** POST /game/economy/bank/deposit | withdraw  { amount } */
  static move(direction: 'deposit' | 'withdraw') {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        const me = asId(req.character?.characterId);
        const amount = (req.body as { amount?: unknown } | undefined)?.amount;
        if (!me) {
          res.status(400).json(errorResponse('Selezione del personaggio richiesta', 'CHARACTER_REQUIRED', undefined, 400, getRequestId(req)));
          return;
        }
        if (typeof amount !== 'number') {
          res.status(400).json(errorResponse('Indica un importo', 'INVALID_AMOUNT', undefined, 400, getRequestId(req)));
          return;
        }
        const wallet = await BankService.moveFunds({ characterId: me, direction, amount });
        res.json(successResponse(wallet, direction === 'deposit' ? 'Versamento eseguito' : 'Prelievo eseguito', getRequestId(req)));
      } catch (error) {
        fail(req, res, error, direction);
      }
    };
  }

  /** GET /game/economy/bank/transactions?page=&limit= */
  static async listTransactions(req: Request, res: Response): Promise<void> {
    try {
      const me = asId(req.character?.characterId);
      if (!me) {
        res.status(400).json(errorResponse('Selezione del personaggio richiesta', 'CHARACTER_REQUIRED', undefined, 400, getRequestId(req)));
        return;
      }
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '30'), 10) || 30));
      const { total, rows } = await BankService.listTransactions(me, page, limit);
      res.json(
        listResponse(
          rows.map((r) => ({
            _id: r._id.toString(),
            kind: r.kind,
            amount: r.amount,
            paymentMethod: r.paymentMethod,
            counterpartyId: r.counterpartyId?.toString(),
            counterpartyName: r.counterpartyName,
            description: r.description,
            note: r.note,
            createdAt: r.createdAt
          })),
          {
            currentPage: page,
            pageSize: limit,
            totalItems: total,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
            hasPreviousPage: page > 1
          },
          undefined,
          getRequestId(req)
        )
      );
    } catch (error) {
      fail(req, res, error, 'transactions');
    }
  }
}
