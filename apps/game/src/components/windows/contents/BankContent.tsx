/**
 * Banca: riepilogo del conto (contanti, deposito, rendita), bonifico a un altro personaggio, versa/preleva fra
 * contanti e deposito e registro delle transazioni. La rendita non è un conto: si spende solo al Mercato.
 *
 * @module components/windows/contents/BankContent
 */

'use client';

import React, { useState } from 'react';

import { useDirectorySearch } from '@/components/messages/Forms';
import { fullNameOf } from '@/components/messages/Conversations';
import { stampOf } from '@/components/messages/format';
import { useBankMove, useBankTransactions, useBankTransfer, useBankWallet } from '@/hooks/useBank';
import { useEconomyServices } from '@/hooks/useEconomyServices';
import { parseError } from '@/lib/api/errors';
import type { BankTransaction } from '@/lib/api/bank';
import type { CharacterListItem } from '@/lib/api/characters';
import styles from '@/styles/components/windows/bank/Bank.module.scss';

const NOTE_MAX = 140;

type Tab = 'transfer' | 'move' | 'register';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'transfer', label: 'Bonifico' },
  { id: 'move', label: 'Versa / Preleva' },
  { id: 'register', label: 'Registro' }
];

/** Etichetta e verso («+»/«−» sempre accompagnati dal testo) di una riga di registro */
function describe(t: BankTransaction): { sign: string; label: string } {
  if (t.kind === 'transfer_in') return { sign: '+', label: `Ricevuto da ${t.counterpartyName ?? 'sconosciuto'}` };
  if (t.kind === 'transfer_out') return { sign: '−', label: `Inviato a ${t.counterpartyName ?? 'sconosciuto'}` };
  if (t.kind === 'deposit') return { sign: '±', label: 'Versamento: dai contanti al deposito' };
  if (t.kind === 'withdrawal') return { sign: '±', label: 'Prelievo: dal deposito ai contanti' };
  return { sign: '−', label: `Acquisto${t.description ? `: ${t.description}` : ''}${t.paymentMethod === 'credit' ? ' (a rendita)' : ''}` };
}

function formatDay(iso?: string): string {
  return iso ? new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
}

function Notes({ error, done }: { error: string; done: string }): React.ReactElement {
  return (
    <p className={`${styles.note} ${error ? styles.noteErr : styles.noteOk}`} role={error ? 'alert' : 'status'}>
      {error ? `✗ ${error}` : done ? `✓ ${done}` : ''}
    </p>
  );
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
    <form className={styles.form} onSubmit={(e) => void submit(e)}>
      <p className={styles.hint}>Il bonifico parte dal deposito ({bankDeposit} penny) e arriva sul deposito del destinatario.</p>

      {chosen ? (
        <div className={styles.chosen}>
          <span>Destinatario: {fullNameOf(chosen)}</span>
          <button type="button" className={styles.button} onClick={() => setChosen(null)}>
            Cambia
          </button>
        </div>
      ) : (
        <div className={styles.field}>
          <label htmlFor="bank-recipient" className={styles.label}>Destinatario</label>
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
        <label htmlFor="bank-amount" className={styles.label}>Importo (penny)</label>
        <input id="bank-amount" className={styles.input} type="number" inputMode="numeric" min={1} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor="bank-note" className={styles.label}>Messaggio (facoltativo)</label>
        <input id="bank-note" className={styles.input} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <Notes error={error} done={done} />
      <button type="submit" className={styles.button} disabled={!valid || transfer.isPending}>
        {transfer.isPending ? 'Invio in corso…' : 'Invia'}
      </button>
    </form>
  );
}

function MoveForm({ cash, bankDeposit }: { cash: number; bankDeposit: number }): React.ReactElement {
  const move = useBankMove();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const amountValue = Number(amount);
  const valid = Number.isInteger(amountValue) && amountValue >= 1;

  const run = async (direction: 'deposit' | 'withdraw') => {
    if (!valid) return;
    setError('');
    setDone('');
    if (amountValue > (direction === 'deposit' ? cash : bankDeposit)) {
      setError(direction === 'deposit' ? 'I contanti non bastano per questo importo.' : 'Il deposito non basta per questo importo.');
      return;
    }
    try {
      await move.mutateAsync({ direction, amount: amountValue });
      setDone(direction === 'deposit' ? `Versati ${amountValue} penny sul deposito.` : `Prelevati ${amountValue} penny dal deposito.`);
      setAmount('');
    } catch (err) {
      setError(parseError(err).getUserMessage());
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => e.preventDefault()}>
      <p className={styles.hint}>Sposta soldi fra i tuoi contanti ({cash} penny) e il tuo deposito ({bankDeposit} penny). La rendita non si può prelevare: si spende solo al Mercato.</p>
      <div className={styles.field}>
        <label htmlFor="bank-move-amount" className={styles.label}>Importo (penny)</label>
        <input id="bank-move-amount" className={styles.input} type="number" inputMode="numeric" min={1} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <Notes error={error} done={done} />
      <div className={styles.buttons}>
        <button type="button" className={styles.button} disabled={!valid || move.isPending} onClick={() => void run('deposit')}>
          Versa
        </button>
        <button type="button" className={styles.button} disabled={!valid || move.isPending} onClick={() => void run('withdraw')}>
          Preleva
        </button>
      </div>
    </form>
  );
}

function Register(): React.ReactElement {
  const transactions = useBankTransactions();
  if (transactions.isLoading) return <p className={styles.message}>Caricamento…</p>;
  if (!transactions.data || transactions.data.list.length === 0) return <p className={styles.message}>Nessuna transazione.</p>;
  return (
    <ul className={styles.table}>
      {transactions.data.list.map((t) => {
        const d = describe(t);
        return (
          <li key={t._id} className={styles.row}>
            <span className={styles.rowDate}>{stampOf(new Date(t.createdAt).getTime(), true)}</span>
            <span>
              {d.label}
              {t.note && <span className={styles.rowNote}>«{t.note}»</span>}
            </span>
            <span className={styles.rowAmount}>
              {d.sign}
              {t.amount} penny
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function BankContent(): React.ReactElement {
  const wallet = useBankWallet();
  const services = useEconomyServices();
  const [tab, setTab] = useState<Tab>('transfer');

  if (wallet.isLoading) return <div className={`${styles.root} ${styles.message}`}>Caricamento…</div>;
  if (wallet.error || !wallet.data) {
    return (
      <div className={`${styles.root} ${styles.message}`} role="alert">
        ✗ Non riesco a leggere il tuo conto. Riprova più tardi.
      </div>
    );
  }
  const finances = wallet.data;
  const { maxWeekly, currentAvailable, nextResetDate } = finances.creditLine;
  const cap = maxWeekly * 4;
  const fill = cap > 0 ? Math.min(100, Math.round((currentAvailable / cap) * 100)) : 0;

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div className={styles.balances}>
          <div className={styles.balance}>
            <span className={styles.balanceLabel}>Contanti</span>
            <span className={styles.balanceValue}>{finances.cash} penny</span>
          </div>
          <div className={styles.balance}>
            <span className={styles.balanceLabel}>Deposito</span>
            <span className={styles.balanceValue}>{finances.bankDeposit} penny</span>
          </div>
          <div className={styles.balance}>
            <span className={styles.balanceLabel}>Rendita</span>
            <span className={styles.balanceValue}>{currentAvailable} penny</span>
            <div className={styles.meter} aria-hidden="true">
              <div className={styles.meterFill} style={{ width: `${fill}%` }} />
            </div>
            <span className={styles.balanceSub}>
              {maxWeekly} a settimana, max {cap} · prossima {formatDay(nextResetDate)} · solo Mercato
            </span>
          </div>
        </div>
        <p className={styles.meta}>
          Classe sociale: {finances.socialClass}
          {services.data && ` · Valore di Credito: ${services.data.available}/${services.data.capacity}`}
        </p>
      </div>

      <div className={styles.divider} aria-hidden="true">
        <img src="/images/anagrafe/barra-ouija.png" alt="" className={styles.dividerImage} />
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Operazioni di banca">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={styles.content}>
        {tab === 'transfer' && <TransferForm bankDeposit={finances.bankDeposit} />}
        {tab === 'move' && <MoveForm cash={finances.cash} bankDeposit={finances.bankDeposit} />}
        {tab === 'register' && <Register />}
      </div>
    </div>
  );
}
