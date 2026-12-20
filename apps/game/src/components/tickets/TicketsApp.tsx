/**
 * Contenuto del popup «Ticket». DOM e classi sono quelli del popup Messaggi (CSS in
 * `messages/MessagesWindow.module.scss`): elenco a sinistra, lettura a destra.
 *
 * Due sezioni:
 * - «I miei ticket»: per TUTTI. Quelli che il personaggio ha aperto, con «Nuovo ticket».
 * - «Gestione (Staff)»: SOLO per lo staff. I ticket degli altri (prendi in carico, rispondi).
 * Un giocatore vede quindi solo «I miei ticket», senza schede.
 */

'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { dayKey, fullDate, hhmm, stampOf } from '@/components/messages/format';
import { Avatar, Icon, UnreadBadge } from '@/components/messages/icons';
import { MessageText } from '@/components/messages/MessageText';
import { RichDescription } from '@/components/shared/RichDescription';
import {
  useAddTicketMessage,
  useCloseTicket,
  useCreateTicket,
  useStaffTicket,
  useStaffTicketActions,
  useStaffTickets,
  useTicketCategories,
  useTicketMessages,
  useUserTickets,
  type StaffTicketFilter,
  type Ticket
} from '@/hooks/useTickets';
import { parseError } from '@/lib/api/errors';
import { logger } from '@/lib/logger';
import { useAuthStore } from '@/store/authStore';
import { useUIStore } from '@/store/uiStore';
import styles from '@/styles/components/tickets/TicketsApp.module.scss';

import { groupCategories } from './CreateTicketModal';

export type TicketsMobileView = 'list' | 'detail';
type Tab = 'staff' | 'mine';
type MineFilter = 'all' | 'open' | 'closed';
type Status = Ticket['status'];
type Sel = null | { k: 'new' } | { k: 'ticket'; id: string };

/** Voce dell'elenco, uguale per i ticket propri e per quelli dello staff */
interface Entry {
  id: string;
  title: string;
  status: Status;
  categoryLabel: string;
  priority: Ticket['priority'];
  unread: number;
  at: number;
  who: string;
}

interface ViewMessage {
  id: string;
  own: boolean;
  staff: boolean;
  name: string;
  content: string;
  at: number;
}

/** Simbolo + parola: lo stato non dipende mai dal solo colore */
const STATUS: Record<Status, { symbol: string; label: string }> = {
  open: { symbol: '●', label: 'Aperto' },
  assigned: { symbol: '◐', label: 'Assegnato' },
  in_progress: { symbol: '◑', label: 'In lavorazione' },
  waiting_user: { symbol: '◔', label: 'In attesa di risposta' },
  closed: { symbol: '✕', label: 'Chiuso' },
  reopened: { symbol: '↻', label: 'Riaperto' }
};

const statusOf = (s: Status) => STATUS[s] ?? STATUS.open;

const MINE_FILTERS: ReadonlyArray<{ value: MineFilter; label: string }> = [
  { value: 'all', label: 'Tutti' },
  { value: 'open', label: 'Aperti' },
  { value: 'closed', label: 'Chiusi' }
];

// Etichette corte: stanno in tre colonne; il significato completo è nel `title`
const STAFF_FILTERS: ReadonlyArray<{ value: StaffTicketFilter; label: string; hint: string }> = [
  { value: 'unassigned', label: 'Liberi', hint: 'Ticket non ancora assegnati' },
  { value: 'mine', label: 'Miei', hint: 'Ticket assegnati a me' },
  { value: 'all', label: 'Tutti', hint: 'Tutti i ticket' }
];

const PRIORITIES: ReadonlyArray<{ value: Ticket['priority']; label: string }> = [
  { value: 'low', label: 'Bassa' },
  { value: 'medium', label: 'Media' },
  { value: 'high', label: 'Alta' },
  { value: 'critical', label: 'Critica' }
];

const when = (iso: string): number => new Date(iso).getTime();

const matches = (e: Entry, q: string): boolean => {
  const needle = q.trim().toLowerCase();
  return !needle || `${e.title} ${e.categoryLabel} ${e.who}`.toLowerCase().includes(needle);
};

function StatusChip({ status }: { status: Status }): JSX.Element {
  const s = statusOf(status);
  const cls = [styles.status, status === 'closed' ? styles.statusClosed : '', status === 'waiting_user' ? styles.statusWaiting : '']
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls}>
      <span aria-hidden="true">{s.symbol}</span>
      {s.label}
    </span>
  );
}

function PriorityChip({ priority }: { priority: Ticket['priority'] }): JSX.Element | null {
  if (priority !== 'high' && priority !== 'critical') return null;
  return <span className={styles.priority}>{priority === 'critical' ? '! CRITICO' : '! ALTA PRIORITÀ'}</span>;
}

// ────────────────────────────────────────────────────────────────────────────
// Lettura di un ticket
// ────────────────────────────────────────────────────────────────────────────

/** Scorre in fondo quando arrivano messaggi o si cambia ticket */
function useScrollToEnd(count: number, key: string) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, key]);
  return ref;
}

function TicketThread({
  ticketId,
  title,
  categoryLabel,
  status,
  priority,
  meta,
  messages,
  loading,
  actions,
  footer,
  onBack
}: {
  ticketId: string;
  title: string;
  categoryLabel: string;
  status: Status;
  priority: Ticket['priority'];
  meta: ReactNode;
  messages: ViewMessage[];
  loading: boolean;
  actions?: ReactNode;
  footer: ReactNode;
  onBack: () => void;
}): JSX.Element {
  const scrollRef = useScrollToEnd(messages.length, ticketId);

  return (
    <>
      <div className="conversation-head">
        <button type="button" className="iconbtn back-mobile" onClick={onBack} aria-label="Torna ai ticket" title="Torna ai ticket">
          <Icon name="back" />
        </button>
        <div className="head-info">
          <h2>{title}</h2>
          <p className="thread-kind">{categoryLabel}</p>
          <div className={styles.chips}>
            <StatusChip status={status} />
            <PriorityChip priority={priority} />
          </div>
          <p className={styles.meta}>{meta}</p>
        </div>
        {actions && <div className="head-controls">{actions}</div>}
      </div>
      <div className="scroll" id="messages" ref={scrollRef}>
        {loading && <p className="no-results">Caricamento messaggi…</p>}
        {!loading && messages.length === 0 && <p className="no-results">Nessun messaggio.</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          return (
            <div key={m.id}>
              {(i === 0 || (prev && dayKey(m.at) !== dayKey(prev.at))) && <div className="date-line">{fullDate(m.at, false)}</div>}
              <article className={`message ${m.own ? 'own' : ''}`.trim()}>
                <Avatar small name={m.name} />
                <div className="bubble">
                  <div className="bubble-head">
                    <span>
                      {m.own ? 'Tu' : m.name}
                      {m.staff && !m.own ? ' · Staff' : ''}
                    </span>
                    <span className="bubble-tools">{hhmm(m.at)}</span>
                  </div>
                  <div className="bubble-body">
                    <MessageText text={m.content} />
                  </div>
                </div>
              </article>
            </div>
          );
        })}
      </div>
      {footer}
    </>
  );
}

/** Compositore senza barra B/I/U: i ticket sono testo semplice e il gestionale non interpreta i tag */
function ReplyBox({
  value,
  onChange,
  onSend,
  busy,
  placeholder
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  busy: boolean;
  placeholder: string;
}): JSX.Element {
  return (
    <div className="composer">
      <div className="compose-editor">
        <textarea
          className="field"
          placeholder={placeholder}
          aria-label="Testo della risposta"
          value={value}
          maxLength={5000}
          disabled={busy}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSend();
            }
          }}
        />
        <div className="compose-bottom">
          <span>{busy ? 'invio…' : 'Ctrl+Invio per inviare'}</span>
          <button type="button" className="btn primary" onClick={onSend} disabled={busy || !value.trim()} title="Invia" aria-label="Invia">
            <Icon name="send" />
          </button>
        </div>
      </div>
    </div>
  );
}

function MineThread({
  ticket,
  draft,
  onDraft,
  onBack,
  onError
}: {
  ticket: Ticket | undefined;
  draft: string;
  onDraft: (v: string) => void;
  onBack: () => void;
  onError: (m: string) => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const ticketId = ticket?._id ?? '';
  const { data, isLoading } = useTicketMessages(ticketId || null);
  const add = useAddTicketMessage();
  const close = useCloseTicket();
  const [confirmClose, setConfirmClose] = useState(false);
  const [closeReason, setCloseReason] = useState('');

  // Aprire il ticket segna letti i messaggi dello staff: si riallineano elenco e badge
  const loaded = !!data;
  useEffect(() => {
    if (!loaded) return;
    void queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] });
    void queryClient.invalidateQueries({ queryKey: ['tickets', 'unreadCount'] });
  }, [loaded, ticketId, queryClient]);

  const messages = useMemo<ViewMessage[]>(
    () =>
      (data ?? []).map((m) => ({
        id: m._id,
        own: m.sender.type === 'character',
        staff: m.sender.type === 'staff',
        name: m.sender.name,
        content: m.content,
        at: when(m.sentAt)
      })),
    [data]
  );

  if (!ticket) {
    return (
      <div className="empty" role="status">
        <p>Ticket non trovato.</p>
      </div>
    );
  }

  const send = async () => {
    const text = draft.trim();
    if (!text || add.isPending) return;
    try {
      await add.mutateAsync({ ticketId: ticket._id, content: text });
      onDraft('');
    } catch (error) {
      logger.error('Invio messaggio ticket fallito:', { error });
      onError(parseError(error).getUserMessage());
    }
  };

  const doClose = async () => {
    try {
      await close.mutateAsync({ ticketId: ticket._id, reason: closeReason.trim() || undefined });
      setConfirmClose(false);
      setCloseReason('');
    } catch (error) {
      logger.error('Chiusura ticket fallita:', { error });
      onError(parseError(error).getUserMessage());
    }
  };

  const isClosed = ticket.status === 'closed';

  return (
    <TicketThread
      ticketId={ticket._id}
      title={ticket.title}
      categoryLabel={ticket.categoryLabel}
      status={ticket.status}
      priority={ticket.priority}
      meta={
        <>
          Creato il {stampOf(when(ticket.createdAt), false)}
          {ticket.assignedTo ? ` · Assegnato a ${ticket.assignedTo.name}` : ''}
        </>
      }
      messages={messages}
      loading={isLoading}
      onBack={onBack}
      actions={
        isClosed ? undefined : confirmClose ? (
          <div className={styles.closeForm} role="group" aria-label="Conferma chiusura">
            <label htmlFor="ticket-close-reason">Motivo (facoltativo, lo legge lo staff)</label>
            <input
              id="ticket-close-reason"
              className="field"
              value={closeReason}
              maxLength={500}
              autoFocus
              placeholder="Es. Risolto da solo, grazie"
              onChange={(e) => setCloseReason(e.target.value)}
            />
            <div className={styles.confirmRow}>
              <button type="button" className="btn danger" onClick={() => void doClose()} disabled={close.isPending}>
                {close.isPending ? 'Chiusura…' : 'Chiudi ticket'}
              </button>
              <button type="button" className="btn" onClick={() => setConfirmClose(false)}>
                Annulla
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirmClose(true)}>
            Chiudi ticket
          </button>
        )
      }
      footer={
        isClosed ? (
          <p className={styles.closedNote}>Questo ticket è chiuso: non si possono inviare nuovi messaggi.</p>
        ) : (
          <ReplyBox value={draft} onChange={onDraft} onSend={() => void send()} busy={add.isPending} placeholder="Scrivi la tua risposta…" />
        )
      }
    />
  );
}

/**
 * Apre «personaggi in attesa» nel gestionale (altra app, altro dominio). Il personaggio vive in
 * `sessionStorage` (per scheda): senza `?sessionId=` la nuova scheda non lo conosce e il pannello
 * risponde «Nessun accesso». Il gestionale lo legge, lo salva e ripulisce l'URL.
 */
function openCharacterPending(): void {
  const sessionId = sessionStorage.getItem('character_session_id');
  const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
  window.open(`${process.env.NEXT_PUBLIC_MANAGEMENT_URL || ''}/characters/character-pending${query}`, '_blank', 'noopener,noreferrer');
}

function StaffThread({
  ticketId,
  draft,
  onDraft,
  onBack,
  onError
}: {
  ticketId: string;
  draft: string;
  onDraft: (v: string) => void;
  onBack: () => void;
  onError: (m: string) => void;
}): JSX.Element {
  const { data, isLoading } = useStaffTicket(ticketId);
  const { reply, take, close, release, setPriority } = useStaffTicketActions(ticketId);
  const [closing, setClosing] = useState(false);
  const [resolution, setResolution] = useState('');
  const ticket = data?.ticket;
  const queryClient = useQueryClient();

  // Aprire il ticket segna letti i messaggi del giocatore: si riallinea il numero su «Gestione»
  const loaded = !!data;
  useEffect(() => {
    if (!loaded) return;
    void queryClient.invalidateQueries({ queryKey: ['tickets', 'staff', 'list'] });
  }, [loaded, ticketId, queryClient]);

  const messages = useMemo<ViewMessage[]>(
    () =>
      (data?.messages ?? []).map((m, i) => ({
        id: m._id ?? m.id ?? String(i),
        own: m.sender.type === 'staff',
        staff: m.sender.type === 'staff',
        name: m.sender.name,
        content: m.content,
        at: when(m.sentAt)
      })),
    [data?.messages]
  );

  if (!ticket) {
    return (
      <div className="empty" role="status">
        <p>{isLoading ? 'Caricamento…' : 'Ticket non trovato.'}</p>
      </div>
    );
  }

  const isUnassigned = !ticket.assignedTo;
  // Lo calcola il backend: il gioco non tiene l'id utente (né nello store né sul personaggio)
  const isMine = !!ticket.assignedToMe;
  const isClosed = ticket.status === 'closed';

  const run = async (action: () => Promise<unknown>, what: string) => {
    try {
      await action();
    } catch (error) {
      logger.error(`${what} fallita:`, { error });
      onError(parseError(error).getUserMessage());
    }
  };

  const send = () => {
    const text = draft.trim();
    if (!text || reply.isPending) return;
    void run(async () => {
      await reply.mutateAsync(text);
      onDraft('');
    }, 'Risposta al ticket');
  };

  return (
    <TicketThread
      ticketId={ticketId}
      title={ticket.title}
      categoryLabel={ticket.categoryLabel}
      status={ticket.status}
      priority={ticket.priority}
      meta={
        <>
          Da {ticket.createdBy?.name ?? 'N/D'} · creato il {stampOf(when(ticket.createdAt), false)}
          {ticket.assignedTo ? ` · assegnato a ${ticket.assignedTo.name}` : ''}
        </>
      }
      messages={messages}
      loading={isLoading}
      onBack={onBack}
      actions={
        isClosed ? undefined : closing ? (
          <div className={styles.closeForm} role="group" aria-label="Chiusura del ticket">
            <label htmlFor="ticket-resolution">Motivo (lo legge il giocatore)</label>
            <input
              id="ticket-resolution"
              className="field"
              value={resolution}
              maxLength={500}
              autoFocus
              placeholder="Es. Problema risolto, grazie della segnalazione"
              onChange={(e) => setResolution(e.target.value)}
            />
            <div className={styles.confirmRow}>
              <button
                type="button"
                className="btn danger"
                disabled={close.isPending}
                onClick={() =>
                  void run(async () => {
                    await close.mutateAsync(resolution.trim());
                    setClosing(false);
                    setResolution('');
                  }, 'Chiusura del ticket')
                }
              >
                {close.isPending ? 'Chiusura…' : 'Chiudi ticket'}
              </button>
              <button type="button" className="btn" onClick={() => setClosing(false)}>
                Annulla
              </button>
            </div>
          </div>
        ) : (
          <>
            {isUnassigned && (
              <button type="button" className="btn primary" disabled={take.isPending} onClick={() => void run(() => take.mutateAsync(), 'Presa in carico')}>
                {take.isPending ? 'Assegnazione…' : 'Prendi in carico'}
              </button>
            )}
            {isMine && (
              <button type="button" className="btn" disabled={release.isPending} onClick={() => void run(() => release.mutateAsync(), 'Rilascio')}>
                {release.isPending ? 'Rilascio…' : 'Rilascia'}
              </button>
            )}
            <label className={styles.priorityPick}>
              <span>Priorità</span>
              <select
                className="field"
                value={ticket.priority}
                disabled={setPriority.isPending}
                onChange={(e) => void run(() => setPriority.mutateAsync(e.target.value as Ticket['priority']), 'Cambio priorità')}
              >
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn" onClick={() => setClosing(true)}>
              Chiudi ticket
            </button>
            {ticket.category === 'character_approval' && (
              <button type="button" className="btn" onClick={openCharacterPending}>
                Approvazione personaggi
              </button>
            )}
          </>
        )
      }
      footer={
        isClosed ? (
          <p className={styles.closedNote}>Ticket chiuso.</p>
        ) : (
          // Si risponde solo a un ticket preso in carico: altrimenti più staff scrivono sullo stesso ticket
          isMine ? (
            <ReplyBox value={draft} onChange={onDraft} onSend={send} busy={reply.isPending} placeholder="Scrivi la risposta (staff)…" />
          ) : (
            <p className={styles.closedNote}>
              {isUnassigned
                ? 'Prendi in carico il ticket per rispondere.'
                : `Assegnato a ${ticket.assignedTo?.name}: solo chi lo ha in carico può rispondere.`}
            </p>
          )
        )
      }
    />
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Nuovo ticket
// ────────────────────────────────────────────────────────────────────────────

function NewTicketForm({
  onCancel,
  onCreated,
  onError
}: {
  onCancel: () => void;
  onCreated: () => void;
  onError: (m: string) => void;
}): JSX.Element {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [content, setContent] = useState('');
  const { data: categories = [], isLoading } = useTicketCategories();
  const create = useCreateTicket();
  const selected = categories.find((c) => c.value === category);
  const canSubmit = !create.isPending && !!title.trim() && !!category && !!content.trim();

  const submit = async () => {
    if (!canSubmit) return;
    try {
      await create.mutateAsync({ title: title.trim(), category, content: content.trim() });
      onCreated();
    } catch (error) {
      logger.error('Creazione ticket fallita:', { error });
      onError(parseError(error).getUserMessage());
    }
  };

  return (
    <>
      <div className="conversation-head">
        <button type="button" className="iconbtn back-mobile" onClick={onCancel} aria-label="Torna ai ticket" title="Torna ai ticket">
          <Icon name="back" />
        </button>
        <div className="head-info">
          <h2>Nuovo ticket</h2>
        </div>
        <button type="button" className="iconbtn" onClick={onCancel} aria-label="Annulla">
          ×
        </button>
      </div>
      <div className="form-area">
        <div className="form-grid">
          <div>
            <label htmlFor="ticket-category">Categoria</label>
            {isLoading ? (
              <p className="status">Caricamento categorie…</p>
            ) : (
              <select id="ticket-category" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Seleziona una categoria</option>
                {groupCategories(categories).map((group) => (
                  <optgroup key={group.department} label={group.label}>
                    {group.items.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
            {selected?.description && <RichDescription className={styles.hint} text={selected.description} html={selected.descriptionHtml} />}
          </div>
          <div>
            <label htmlFor="ticket-title">Titolo</label>
            <input
              id="ticket-title"
              className="field"
              value={title}
              maxLength={100}
              placeholder="Descrivi brevemente il problema"
              onChange={(e) => setTitle(e.target.value)}
            />
            <p className={styles.counter}>{title.length}/100</p>
          </div>
          <div>
            <label htmlFor="ticket-content">Descrizione</label>
            <textarea
              id="ticket-content"
              className={`field ${styles.textarea}`}
              value={content}
              maxLength={5000}
              placeholder="Descrivi dettagliatamente la tua richiesta o il problema…"
              onChange={(e) => setContent(e.target.value)}
            />
            <p className={styles.counter}>{content.length}/5000</p>
          </div>
          <div className="form-actions">
            <button type="button" className="btn primary" onClick={() => void submit()} disabled={!canSubmit}>
              {create.isPending ? 'Invio…' : 'Invia richiesta'}
            </button>
            <button type="button" className="btn" onClick={onCancel} disabled={create.isPending}>
              Annulla
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// App
// ────────────────────────────────────────────────────────────────────────────

export function TicketsApp({
  openedAt,
  onViewChange
}: {
  openedAt?: number | undefined;
  onViewChange?: ((view: TicketsMobileView) => void) | undefined;
}): JSX.Element {
  // Stesso permesso del ramo master della chat
  const isStaff = useAuthStore((s) => s.hasGamePermission('game:chat:master-action'));
  const addToast = useUIStore((s) => s.addToast);
  const toast = (message: string, type: 'info' | 'error' = 'info') => addToast({ type, message });

  // Chi non è staff non ha la sezione Gestione: `activeTab` lo riporta sempre su «I miei ticket»
  const [tab, setTab] = useState<Tab>('mine');
  const activeTab: Tab = isStaff ? tab : 'mine';
  const [sel, setSel] = useState<Sel>(null);
  const [mineFilter, setMineFilter] = useState<MineFilter>('all');
  const [staffFilter, setStaffFilter] = useState<StaffTicketFilter>('unassigned');
  const [query, setQuery] = useState('');
  // Bozze di risposta per ticket: restano finché la finestra è aperta (anche ridotta a icona)
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const setDraft = (id: string) => (value: string) => setDrafts((d) => ({ ...d, [id]: value }));

  // Riaprire il popup (singleton) riporta all'elenco
  useEffect(() => {
    setSel(null);
  }, [openedAt]);

  // Lo staff apre su «Gestione» (il permesso può arrivare dopo il primo render)
  const staffSeen = useRef(false);
  useEffect(() => {
    if (isStaff && !staffSeen.current) {
      staffSeen.current = true;
      setTab('staff');
    }
  }, [isStaff]);

  const mineQuery = useUserTickets(undefined);
  const staffQuery = useStaffTickets(staffFilter, isStaff && activeTab === 'staff');

  const mineTickets = useMemo(() => mineQuery.data ?? [], [mineQuery.data]);
  const mineEntries = useMemo<Entry[]>(
    () =>
      mineTickets.map((t) => ({
        id: t._id,
        title: t.title,
        status: t.status,
        categoryLabel: t.categoryLabel,
        priority: t.priority,
        unread: t.unreadMessages ?? 0,
        at: when(t.createdAt),
        who: t.assignedTo?.name ?? ''
      })),
    [mineTickets]
  );
  const staffEntries = useMemo<Entry[]>(
    () =>
      (staffQuery.data ?? []).map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        categoryLabel: t.categoryLabel,
        priority: t.priority,
        unread: t.unreadMessages ?? 0,
        at: when(t.createdAt),
        who: t.createdBy?.name ?? ''
      })),
    [staffQuery.data]
  );

  const entries = activeTab === 'staff' ? staffEntries : mineEntries;
  const loading = activeTab === 'staff' ? staffQuery.isLoading : mineQuery.isLoading;
  const failed = activeTab === 'staff' ? staffQuery.isError : mineQuery.isError;

  const list = useMemo(() => {
    let out = entries.filter((e) => matches(e, query));
    // «Aperti» = non chiusi (i ticket propri si leggono sempre tutti: serve per ritrovare quello aperto)
    if (activeTab === 'mine' && mineFilter !== 'all') out = out.filter((e) => (mineFilter === 'closed') === (e.status === 'closed'));
    return [...out].sort((a, b) => b.at - a.at);
  }, [entries, query, activeTab, mineFilter]);

  const mobileView: TicketsMobileView = sel === null ? 'list' : 'detail';
  useEffect(() => {
    onViewChange?.(mobileView);
  }, [mobileView, onViewChange]);

  const unreadMine = mineEntries.reduce((n, e) => n + e.unread, 0);
  // Il numero su «Gestione» vale anche quando si è su «I miei»: viene dall'elenco completo, sempre attivo per lo staff
  // e lo stesso vale per i numeri di ogni filtro (Liberi / Miei / Tutti): tre elenchi sempre attivi per lo staff
  const unreadOf = (list: ReadonlyArray<{ status: Status; unreadMessages?: number | undefined }> | undefined): number =>
    (list ?? []).reduce((n, t) => n + (t.status === 'closed' ? 0 : (t.unreadMessages ?? 0)), 0);
  const staffFilterUnread: Record<StaffTicketFilter, number> = {
    unassigned: unreadOf(useStaffTickets('unassigned', isStaff).data),
    mine: unreadOf(useStaffTickets('mine', isStaff).data),
    all: unreadOf(useStaffTickets('all', isStaff).data)
  };
  const unreadStaff = staffFilterUnread.all;

  const switchTab = (next: Tab) => {
    if (next === activeTab) return;
    setTab(next);
    setSel(null);
    setQuery('');
  };

  const selectedId = sel?.k === 'ticket' ? sel.id : null;

  const renderContent = (): JSX.Element => {
    if (sel?.k === 'new') {
      return (
        <NewTicketForm
          onCancel={() => setSel(null)}
          onCreated={() => {
            setSel(null);
            setTab('mine');
            toast('Ticket inviato. Troverai la risposta qui.');
          }}
          onError={(m) => toast(m, 'error')}
        />
      );
    }
    if (sel?.k === 'ticket') {
      return activeTab === 'staff' ? (
        <StaffThread
          key={sel.id}
          ticketId={sel.id}
          draft={drafts[sel.id] ?? ''}
          onDraft={setDraft(sel.id)}
          onBack={() => setSel(null)}
          onError={(m) => toast(m, 'error')}
        />
      ) : (
        <MineThread
          key={sel.id}
          ticket={mineTickets.find((t) => t._id === sel.id)}
          draft={drafts[sel.id] ?? ''}
          onDraft={setDraft(sel.id)}
          onBack={() => setSel(null)}
          onError={(m) => toast(m, 'error')}
        />
      );
    }
    return (
      <div className="empty">
        <Icon name="object" />
        <h2>{activeTab === 'staff' ? 'Gestione ticket' : 'I miei ticket'}</h2>
        <p>
          Seleziona un ticket
          {activeTab === 'mine' && (
            <>
              <br />o aprine uno nuovo.
            </>
          )}
        </p>
      </div>
    );
  };

  const filters = activeTab === 'staff' ? STAFF_FILTERS : MINE_FILTERS;
  const activeFilter = activeTab === 'staff' ? staffFilter : mineFilter;
  const pickFilter = (value: string) => (activeTab === 'staff' ? setStaffFilter(value as StaffTicketFilter) : setMineFilter(value as MineFilter));

  return (
    <div className="body" data-mobile-view={mobileView}>
      <aside className="sidebar" id="ticket-sidebar">
        <div className="sheet-switch">
          <nav className="mode" aria-label="Sezioni dei ticket">
            {isStaff && (
              <button type="button" className={activeTab === 'staff' ? 'active' : ''} aria-pressed={activeTab === 'staff'} onClick={() => switchTab('staff')}>
                GESTIONE (STAFF)
                <UnreadBadge count={unreadStaff} extra="mode-unread" />
              </button>
            )}
            <button type="button" className={activeTab === 'mine' ? 'active' : ''} aria-pressed={activeTab === 'mine'} onClick={() => switchTab('mine')}>
              I MIEI TICKET
              <UnreadBadge count={unreadMine} extra="mode-unread" />
            </button>
          </nav>
        </div>
        <div className="side-head">
          {activeTab === 'mine' && (
            <div className="commands">
              <button type="button" className="btn primary" onClick={() => setSel({ k: 'new' })}>
                <Icon name="pen" /> Nuovo ticket
              </button>
            </div>
          )}
          <div className="archive-search">
            <div className="archive-field">
              <input
                type="search"
                placeholder="Cerca per titolo o categoria"
                aria-label="Cerca nei ticket"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className="iconbtn" onClick={() => setQuery('')} aria-label="Cancella ricerca">
                  ×
                </button>
              )}
            </div>
            <span className="archive-count" aria-live="polite" hidden={!query}>
              {list.length} {list.length === 1 ? 'ticket trovato' : 'ticket trovati'}
            </span>
          </div>
          <div className={styles.filters} role="group" aria-label="Filtra i ticket">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`btn ${styles.filterBtn} ${activeFilter === f.value ? styles.filterActive : ''}`.trim()}
                title={'hint' in f ? f.hint : undefined}
                aria-pressed={activeFilter === f.value}
                onClick={() => pickFilter(f.value)}
              >
                {f.label}
                {activeTab === 'staff' && <UnreadBadge count={staffFilterUnread[f.value as StaffTicketFilter] ?? 0} />}
              </button>
            ))}
          </div>
        </div>
        <div className="index-slot" id="ticket-index">
          <div className="thread-list" aria-label="Elenco dei ticket">
            {loading && <p className="no-results">Caricamento…</p>}
            {failed && <p className="no-results">Errore nel caricamento dei ticket.</p>}
            {!loading && !failed && list.length === 0 && (
              <p className="no-results">{query ? 'Nessun ticket corrisponde alla ricerca.' : 'Nessun ticket.'}</p>
            )}
            {list.map((e) => {
              const isSel = selectedId === e.id;
              const st = statusOf(e.status);
              return (
                <div key={e.id} data-cat="off" className={`thread ${isSel ? 'selected' : ''}`}>
                  <button type="button" className="thread-main" aria-current={isSel} onClick={() => setSel({ k: 'ticket', id: e.id })}>
                    <Avatar group groupIcon="object" name={e.title} />
                    <span className="thread-copy">
                      <span className="thread-top">
                        <span className="thread-name">{e.title}</span>
                        <UnreadBadge count={e.unread} />
                      </span>
                      <span className="thread-subline">
                        <span className="thread-preview">
                          {e.categoryLabel}
                          {e.who ? ` · ${e.who}` : ''}
                        </span>
                      </span>
                      <span className="thread-stamp-row">
                        <span className="category">
                          <span aria-hidden="true">{st.symbol}</span> {st.label}
                          {e.priority === 'high' || e.priority === 'critical' ? ' · ! priorità' : ''}
                        </span>
                        <span className="date">{stampOf(e.at, false)}</span>
                      </span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      <main className="workspace" aria-label="Lettura dei ticket">
        <section className="content" id="ticket-content">
          {renderContent()}
        </section>
      </main>
    </div>
  );
}
