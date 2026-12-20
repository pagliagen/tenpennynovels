/**
 * Bank API Service
 *
 * - GET  /game/economy/bank
 * - POST /game/economy/bank/deposit | withdraw
 * - POST /game/economy/bank/transfer
 * - GET  /game/economy/bank/transactions
 *
 * @module lib/api/bank
 */

import { apiClient } from './client';

export interface BankWallet {
  cash: number;
  bankDeposit: number;
  socialClass: string;
  creditLine: { maxWeekly: number; currentAvailable: number; nextResetDate?: string };
}

export type TransactionKind = 'transfer_in' | 'transfer_out' | 'purchase' | 'deposit' | 'withdrawal';

export interface BankTransaction {
  _id: string;
  kind: TransactionKind;
  amount: number;
  paymentMethod?: 'cash' | 'credit';
  counterpartyId?: string;
  counterpartyName?: string;
  description?: string;
  note?: string;
  createdAt: string;
}

export interface TransactionsPage {
  list: BankTransaction[];
  pagination: { currentPage: number; totalPages: number; totalItems: number; hasNextPage: boolean };
}

export const bankApi = {
  async getWallet(): Promise<BankWallet> {
    const response = await apiClient.get<{ data: BankWallet }>('/game/economy/bank');
    return response.data.data;
  },

  async transfer(input: { toCharacterId: string; amount: number; note?: string }): Promise<BankWallet> {
    const response = await apiClient.post<{ data: BankWallet }>('/game/economy/bank/transfer', input);
    return response.data.data;
  },

  async moveFunds(direction: 'deposit' | 'withdraw', amount: number): Promise<BankWallet> {
    const response = await apiClient.post<{ data: BankWallet }>(`/game/economy/bank/${direction}`, { amount });
    return response.data.data;
  },

  async getTransactions(page = 1, limit = 30): Promise<TransactionsPage> {
    const response = await apiClient.get<TransactionsPage>('/game/economy/bank/transactions', { params: { page, limit } });
    return response.data;
  },
};
