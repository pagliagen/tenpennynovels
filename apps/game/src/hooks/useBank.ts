/**
 * useBank Hooks
 *
 * Saldo, registro e bonifici. Il bonifico NON è un toggle ottimistico: il saldo vero lo calcola il server, quindi
 * si scrive nella cache il saldo restituito (e quello del Mercato, che mostra gli stessi penny) invece di indovinarlo.
 *
 * @module hooks/useBank
 */

import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';

import { bankApi, type BankWallet, type TransactionsPage } from '@/lib/api/bank';
import { queryKeys } from '@/lib/api/queryClient';
import type { GeneralStoreResponse } from '@/types/economy';

export function useBankWallet(): UseQueryResult<BankWallet, Error> {
  return useQuery({ queryKey: queryKeys.bank.wallet, queryFn: () => bankApi.getWallet(), staleTime: 30 * 1000, refetchOnMount: 'always' });
}

export function useBankTransactions(): UseQueryResult<TransactionsPage, Error> {
  return useQuery({ queryKey: queryKeys.bank.transactions, queryFn: () => bankApi.getTransactions(1, 50), staleTime: 30 * 1000, refetchOnMount: 'always' });
}

/** Salda cache del conto e del Mercato (mostra gli stessi penny) con il saldo restituito dal server */
function applyWallet(queryClient: ReturnType<typeof useQueryClient>, wallet: BankWallet): void {
  queryClient.setQueryData<BankWallet>(queryKeys.bank.wallet, (cur) => ({
    ...wallet,
    creditLine: { ...wallet.creditLine, nextResetDate: wallet.creditLine.nextResetDate ?? cur?.creditLine.nextResetDate }
  }));
  queryClient.setQueryData<GeneralStoreResponse>(queryKeys.market.all, (cur) =>
    cur?.character
      ? { ...cur, character: { ...cur.character, finances: { ...cur.character.finances, cash: wallet.cash, bankDeposit: wallet.bankDeposit } } }
      : cur
  );
  // Il registro ha una riga nuova: è l'unico dato che il client non può calcolare
  // refetchType 'all': la scheda Registro può essere smontata, e il gioco ha refetchOnMount: false globale
  void queryClient.invalidateQueries({ queryKey: queryKeys.bank.transactions, refetchType: 'all' });
}

export function useBankTransfer(): UseMutationResult<BankWallet, Error, { toCharacterId: string; amount: number; note?: string }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => bankApi.transfer(input),
    onSuccess: (wallet) => applyWallet(queryClient, wallet),
  });
}

/** Versa (contanti → deposito) o preleva (deposito → contanti) */
export function useBankMove(): UseMutationResult<BankWallet, Error, { direction: 'deposit' | 'withdraw'; amount: number }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ direction, amount }) => bankApi.moveFunds(direction, amount),
    onSuccess: (wallet) => applyWallet(queryClient, wallet),
  });
}
