/**
 * Bank Content Component
 *
 * Banca: riepilogo del conto (le stesse informazioni del Mercato), bonifico a un altro personaggio e registro
 * delle transazioni. Layout provvisorio.
 *
 * @module components/windows/contents/BankContent
 */

'use client';

import React, { useState } from 'react';

import { useDirectorySearch } from '@/components/messages/Forms';
import { fullNameOf } from '@/components/messages/Conversations';
import { stampOf } from '@/components/messages/format';
import { useBankTransactions, useBankTransfer, useBankWallet } from '@/hooks/useBank';
import { useEconomyServices } from '@/hooks/useEconomyServices';
import { parseError } from '@/lib/api/errors';
import type { BankTransaction } from '@/lib/api/bank';
import type { CharacterListItem } from '@/lib/api/characters';
import styles from '@/styles/components/windows/bank/Bank.module.scss';

const NOTE_MAX = 140;

/** Etichetta e verso («+»/«−» sempre accompagnati dal testo) di una riga di registro */
function describe(t: BankTransaction): { sign: string; label: string } {
  if (t.kind === 'transfer_in') return { sign: '+', label: `Ricevuto da ${t.counterpartyName ?? 'sconosciuto'}` };
  if (t.kind === 'transfer_out') return { sign: '−', label: `Inviato a ${t.counterpartyName ?? 'sconosciuto'}` };
  return { sign: '−', label: `Acquisto${t.description ? `: ${t.description}` : ''}${t.paymentMethod === 'credit' ? ' (a credito)' : ''}` };
}

function TransferForm({ bankDeposit }: { bankDeposit: number }): React.ReactElement {
  const transfer = useBankTransfer();
  const [term, setTerm] = useState('');
  const [chosen, setChosen] = useState<CharacterListItem | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const matches = useDirectorySearch(term, !chosen);

  const amountValue = Number(amount);
  const valid = chosen !== null && Number.isInteger(amountValue) && amountValue >= 1;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!chosen || !valid) return;
    setError('');
    setDone('');
    if (amountValue > bankDeposit) {
      setError('Il deposito non basta per questo importo.');
      return;
    }
    try {
      await transfer.mutateAsync({ toCharacterId: chosen._id, amount: amountValue, ...(note.trim() ? { note: note.trim() } : {}) });
      setDone(`Bonifico eseguito: ${amountValue} penny a ${fullNameOf(chosen)}.`);
      setAmount('');
      setNote('');
      setChosen(null);
      setTerm('');
    } catch (err) {
      setError(parseError(err).getUserMessage());
    }
  };

  return (
    <form className={styles.section} onSubmit={(e) => void submit(e)}>
      <h3 className={styles.sectionTitle}>Invia denaro</h3>
      <p className={styles.empty}>Il bonifico parte dal deposito ({bankDeposit} penny) e arriva sul deposito del destinatario.</p>

      {chosen ? (
        <div className={styles.chosen}>
          <span>Destinatario: {fullNameOf(chosen)}</span>
          <button type="button" className={styles.button} onClick={() => setChosen(null)}>
            Cambia
          </button>
        </div>
      ) : (
        <div className={styles.field}>
          <label htmlFor="bank-recipient">Destinatario</label>
          <input
            id="bank-recipient"
            className={styles.input}
            type="search"
            autoComplete="off"
            placeholder="Cerca per nome o cognome…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          {matches.length > 0 && (
            <ul className={styles.results}>
              {matches.map((c) => (
                <li key={c._id}>
                  <button type="button" className={styles.resultButton} onClick={() => setChosen(c)}>
                    {fullNameOf(c)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className={styles.field}>
        <label htmlFor="bank-amount">Importo (penny)</label>
        <input
          id="bank-amount"
          className={styles.input}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="bank-note">Messaggio (facoltativo)</label>
        <input id="bank-note" className={styles.input} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {error && (
        <div className={styles.error} role="alert">
          Errore: {error}
        </div>
      )}
      {done && <div className={styles.error} role="status">{done}</div>}

      <button type="submit" className={styles.button} disabled={!valid || transfer.isPending}>
        {transfer.isPending ? 'Invio in corso…' : 'Invia'}
      </button>
    </form>
  );
}

export function BankContent(): React.ReactElement {
  const wallet = useBankWallet();
  const transactions = useBankTransactions();
  const services = useEconomyServices();

  if (wallet.isLoading) return <div className={styles.bank}>Caricamento…</div>;
  if (wallet.error || !wallet.data) {
    return (
      <div className={styles.bank}>
        <p role="alert">Errore: non riesco a leggere il tuo conto. Riprova più tardi.</p>
      </div>
    );
  }
  const finances = wallet.data;

  return (
    <div className={styles.bank}>
      <h2 className={styles.title}>Banca</h2>

      <div className={styles.walletBar}>
        <span>Contanti: {finances.cash} penny</span>
        <span>Deposito: {finances.bankDeposit} penny</span>
        <span>Classe sociale: {finances.socialClass}</span>
        <span>Credito: {finances.creditLine.currentAvailable} penny (rendita {finances.creditLine.maxWeekly} a settimana)</span>
        {services.data && <span>Valore di Credito: {services.data.available}/{services.data.capacity}</span>}
      </div>

      <TransferForm bankDeposit={finances.bankDeposit} />

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Registro delle transazioni</h3>
        {transactions.isLoading && <p className={styles.empty}>Caricamento…</p>}
        {transactions.data && transactions.data.list.length === 0 && <p className={styles.empty}>Nessuna transazione.</p>}
        <ul className={styles.table}>
          {transactions.data?.list.map((t) => {
            const d = describe(t);
            return (
              <li key={t._id} className={styles.row}>
                <span>{stampOf(new Date(t.createdAt).getTime(), true)}</span>
                <span>
                  {d.label}
                  {t.note && <span className={styles.note}>«{t.note}»</span>}
                </span>
                <span>
                  {d.sign}
                  {t.amount} penny
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
