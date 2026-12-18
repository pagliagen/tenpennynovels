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
  return useQuery({ queryKey: queryKeys.bank.wallet, queryFn: () => bankApi.getWallet(), staleTime: 30 * 1000 });
}

export function useBankTransactions(): UseQueryResult<TransactionsPage, Error> {
  return useQuery({ queryKey: queryKeys.bank.transactions, queryFn: () => bankApi.getTransactions(1, 50), staleTime: 30 * 1000 });
}

export function useBankTransfer(): UseMutationResult<BankWallet, Error, { toCharacterId: string; amount: number; note?: string }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => bankApi.transfer(input),
    onSuccess: (wallet) => {
      queryClient.setQueryData<BankWallet>(queryKeys.bank.wallet, wallet);
      queryClient.setQueryData<GeneralStoreResponse>(queryKeys.market.all, (cur) =>
        cur?.character
          ? { ...cur, character: { ...cur.character, finances: { ...cur.character.finances, cash: wallet.cash, bankDeposit: wallet.bankDeposit } } }
          : cur
      );
      // Il registro ha una riga nuova: è l'unico dato che il client non può calcolare
      void queryClient.invalidateQueries({ queryKey: queryKeys.bank.transactions });
    },
  });
}
