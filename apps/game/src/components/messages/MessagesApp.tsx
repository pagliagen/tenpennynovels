/**
 * Popup Messaggi: sidebar (interruttore, comandi, ricerca, elenco) e area di lavoro.
 * DOM identico al prototipo; i dati vengono dagli hook esistenti (chat OFF, Posta).
 * Lo stato di selezione è locale: la finestra è un singleton (`messages-main`).
 */

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import {
  useCreateOffGameChatAndSync,
  useOffGameChats,
  useOffGameChatWebSocket,
  useOffGameUnreadCount
} from '@/hooks/useOffGameChat';
import { onGameMessagesKeys, useOnGameThreads, useOnGameUnreadCount } from '@/hooks/useOnGameMessages';
import { onGameMessagesApi, type ThreadListResponse } from '@/lib/api/onGameMessages';
import { parseError } from '@/lib/api/errors';
import { offGameChatApi } from '@/lib/api/offGameChat';
import { queryKeys } from '@/lib/api/queryClient';
import { logger } from '@/lib/logger';
import { includesQuery, splitByQuery, stripFormatting } from '@/lib/messages/messageFormat';
import { useAuthStore } from '@/store/authStore';
import { useUIStore } from '@/store/uiStore';
import type { ChatPreview } from '@/types/offGameChat';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { FilterBar, OffConversation, OnConversation, PersonPane, fullNameOf, type OnPartner } from './Conversations';
import { EventDraft, GroupForm, MembersPanel, useDirectorySearch } from './Forms';
import { firstName, stampOf } from './format';
import { Avatar, CATS, CAT_ICON, Icon, UnreadBadge, type Cat, type FilterCat } from './icons';

export type Mode = 'off' | 'on';
export type MobileView = 'list' | 'detail';

type Sel =
  | null
  | { k: 'chat'; id: string }
  | { k: 'thread'; id: string }
  | { k: 'draft'; partner: OnPartner; cat: Cat }
  | { k: 'event'; partner: OnPartner | null }
  | { k: 'person'; partner: OnPartner; cat: FilterCat }
  | { k: 'group' }
  | { k: 'members'; id: string }
  | { k: 'opening'; name: string };

interface Entry {
  id: string;
  kind: Mode;
  title: string;
  preview: string;
  at: number;
  unread: number;
  group: boolean;
  groupIcon?: 'group' | 'event';
  avatar?: string | undefined;
  cat: Cat;
  partner?: OnPartner;
  /** Solo OFF: si può uscire solo dai gruppi */
  canDelete: boolean;
}

export interface MessagesAppProps {
  mode: Mode;
  openedAt?: number | undefined;
  prefilledRecipientId?: string | undefined;
  prefilledRecipientName?: string | undefined;
  autoStart?: boolean | undefined;
  /** Il `.window` del prototipo porta data-mode e data-mobile-view: li legge il CSS */
  onViewChange?: ((view: { mode: Mode; mobileView: MobileView }) => void) | undefined;
}

function Highlight({ text, q }: { text: string; q: string }): JSX.Element {
  return (
    <>
      {splitByQuery(text, q).map((p, i) => (p.match ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </>
  );
}

/**
 * Mappa chiave→testo (bozze, oggetti) salvata in `sessionStorage` per personaggio: sopravvive alla chiusura della
 * finestra ma non alla scheda. Mai `localStorage`: è condiviso fra personaggi e utenti dello stesso browser.
 */
function usePersistedMap(name: string, ownerId: string | undefined) {
  const storageKey = ownerId ? `messages:${name}:${ownerId}` : null;
  const [value, setValue] = useState<Record<string, string>>(() => {
    if (!storageKey || typeof window === 'undefined') return {};
    try {
      const parsed: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? '{}');
      if (!parsed || typeof parsed !== 'object') return {};
      return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (!storageKey) return;
    const filled = Object.fromEntries(Object.entries(value).filter(([, text]) => text));
    try {
      if (Object.keys(filled).length > 0) window.sessionStorage.setItem(storageKey, JSON.stringify(filled));
      else window.sessionStorage.removeItem(storageKey);
    } catch {
      // storage pieno o disattivato: la bozza resta solo in memoria
    }
  }, [value, storageKey]);
  return [value, setValue] as const;
}

export function MessagesApp({
  mode: initialMode,
  openedAt,
  prefilledRecipientId,
  prefilledRecipientName,
  autoStart = false,
  onViewChange
}: MessagesAppProps): JSX.Element {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.selectedCharacter);
  const addToast = useUIStore((s) => s.addToast);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [sel, setSel] = useState<Sel>(null);
  const [queries, setQueries] = useState<Record<Mode, string>>({ off: '', on: '' });
  const [filter, setFilter] = useState<FilterCat>('all');
  const [drafts, setDrafts] = usePersistedMap('drafts', me?._id);
  const [subjects, setSubjects] = usePersistedMap('subjects', me?._id);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTerm, setPickerTerm] = useState('');
  const [picked, setPicked] = useState<OnPartner | null>(null);
  const [confirmLeave, setConfirmLeave] = useState<string | null>(null);
  const confirmRef = useRef<HTMLDialogElement | null>(null);
  const guideRef = useRef<HTMLDialogElement | null>(null);

  const { data: chats = [], isLoading: chatsLoading } = useOffGameChats();
  const { data: onData, isLoading: onLoading } = useOnGameThreads();
  const { data: offUnread = 0 } = useOffGameUnreadCount();
  const { data: onUnread = 0 } = useOnGameUnreadCount();
  const { createAndSync } = useCreateOffGameChatAndSync();
  useOffGameChatWebSocket(sel?.k === 'chat' || sel?.k === 'members' ? sel.id : null);

  const toast = (message: string, type: 'info' | 'error' = 'info') => addToast({ type, message });

  // ── apertura da altri punti del gioco (Presenti, Scheda, Anagrafe) ─────────
  const startedRef = useRef<string | null>(null);
  useEffect(() => {
    setMode(initialMode);
    setFilter('all');
    if (!prefilledRecipientId || !prefilledRecipientName) return;
    const key = `${prefilledRecipientId}-${openedAt ?? 0}`;
    if (startedRef.current === key) return;
    startedRef.current = key;
    setMode('off');
    if (!autoStart) {
      setPickerOpen(true);
      setPickerTerm(prefilledRecipientName);
      return;
    }
    setSel({ k: 'opening', name: prefilledRecipientName });
    void (async () => {
      try {
        const id = await createAndSync({ type: 'direct', participants: [prefilledRecipientId] });
        if (startedRef.current !== key) return;
        setSel(id ? { k: 'chat', id } : null);
      } catch (error) {
        logger.error('Apertura chat OFF-GAME fallita:', { error });
        if (startedRef.current !== key) return;
        setSel(null);
        toast(parseError(error).getUserMessage(), 'error');
      }
    })();
    // toast cambia a ogni render ma dipende solo dallo store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, openedAt, prefilledRecipientId, prefilledRecipientName, autoStart, createAndSync]);

  useEffect(() => {
    const el = confirmRef.current;
    if (!el) return;
    if (confirmLeave && !el.open) el.showModal();
    if (!confirmLeave && el.open) el.close();
  }, [confirmLeave]);

  // ── elenchi ────────────────────────────────────────────────────────────────
  const offEntries = useMemo<Entry[]>(
    () =>
      chats.map((c: ChatPreview) => {
        const group = c.type === 'group';
        return {
          id: c._id,
          kind: 'off',
          title: group ? c.name || 'Gruppo' : firstName(c.participants[0]?.name ?? ''),
          preview: stripFormatting(c.lastMessage?.content ?? 'Nuova conversazione'),
          at: new Date(c.lastMessage?.sentAt ?? c.lastActivity).getTime(),
          unread: c.unreadCount,
          group,
          avatar: group ? c.avatar : c.participants[0]?.avatar,
          cat: 'posta' as Cat,
          canDelete: group
        };
      }),
    [chats]
  );

  const onEntries = useMemo<Entry[]>(
    () =>
      (onData?.threads ?? []).map((t) => {
        const unread = me ? (t.unreadCount?.[me._id] ?? 0) : 0;
        if (t.category === 'evento') {
          return {
            id: t._id,
            kind: 'on',
            title: t.title ?? 'Evento',
            preview: stripFormatting(t.lastMessagePreview),
            at: new Date(t.lastMessageAt).getTime(),
            unread,
            group: true,
            groupIcon: 'event',
            cat: 'evento' as Cat,
            canDelete: true
          };
        }
        const p = t.participants.find((x) => x._id !== me?._id) ?? t.participants[0];
        const name = p ? fullNameOf(p) : 'Sconosciuto';
        return {
          id: t._id,
          kind: 'on',
          title: name,
          preview: stripFormatting(t.lastMessagePreview),
          at: new Date(t.lastMessageAt).getTime(),
          unread,
          group: false,
          avatar: p?.avatar,
          cat: t.category as Cat,
          partner: { id: p?._id ?? '', name, avatar: p?.avatar },
          canDelete: false
        };
      }),
    [onData, me]
  );

  const query = queries[mode].trim();
  // Oltre a nome e anteprima si cerca nel testo di tutti i messaggi (lato server, solo le proprie conversazioni)
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(id);
  }, [query]);
  const { data: textMatches } = useQuery({
    queryKey: ['messages', 'search', mode, debouncedQuery],
    queryFn: () => (mode === 'off' ? offGameChatApi.searchChatIds(debouncedQuery) : onGameMessagesApi.searchThreadIds(debouncedQuery)),
    enabled: debouncedQuery.length >= 2,
    staleTime: 30 * 1000
  });
  const textMatchIds = useMemo(() => new Set(debouncedQuery === query ? (textMatches ?? []) : []), [textMatches, debouncedQuery, query]);
  // Ordine congelato: «non letti prima, poi più recenti» vale UNA volta, quando arrivano i dati.
  // Da lì ogni conversazione tiene la sua posizione (aprirne una azzera il contatore e la farebbe
  // scendere mentre la leggi); quelle nate dopo stanno in cima. Si rifà solo riaprendo la finestra.
  const frozenRank = useRef<Record<Mode, Map<string, number> | null>>({ off: null, on: null });
  const list = useMemo(() => {
    const src = mode === 'off' ? offEntries : onEntries;
    if (!frozenRank.current[mode] && src.length > 0) {
      const ranked = [...src].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.at - a.at);
      frozenRank.current[mode] = new Map(ranked.map((e, i) => [e.id, i]));
    }
    const rank = frozenRank.current[mode];
    return src
      .filter((e) => mode === 'off' || filter === 'all' || e.cat === filter)
      .filter((e) => !query || includesQuery(e.title, query) || includesQuery(e.preview, query) || textMatchIds.has(e.id))
      .sort((a, b) => (rank?.get(a.id) ?? -1) - (rank?.get(b.id) ?? -1) || b.at - a.at);
  }, [mode, offEntries, onEntries, filter, query, textMatchIds]);

  const overview = mode === 'on' && sel === null;
  const mobileView: MobileView = sel === null ? 'list' : 'detail';
  useEffect(() => {
    onViewChange?.({ mode, mobileView });
  }, [mode, mobileView, onViewChange]);
  const selectedId = sel?.k === 'chat' || sel?.k === 'thread' ? sel.id : null;
  const loading = mode === 'off' ? chatsLoading : onLoading;

  // ── azioni ─────────────────────────────────────────────────────────────────
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setSel(null);
    setFilter('all');
    setPickerOpen(false);
    setPicked(null);
  };

  const closePicker = () => {
    setPickerOpen(false);
    setPickerTerm('');
    setPicked(null);
  };

  const people = useDirectorySearch(pickerTerm, pickerOpen && !picked);

  const chooseRecipient = async (c: { _id: string; name: string; surname?: string | undefined; avatar?: string | undefined }) => {
    const fullName = [c.name, c.surname].filter(Boolean).join(' ');
    if (mode === 'on') {
      setPicked({ id: c._id, name: fullName, avatar: c.avatar });
      return;
    }
    closePicker();
    try {
      const id = await createAndSync({ type: 'direct', participants: [c._id] });
      if (id) setSel({ k: 'chat', id });
    } catch (error) {
      toast(parseError(error).getUserMessage(), 'error');
    }
  };

  /** Apre (o prepara) la conversazione di una tipologia con un PG */
  const openOnWith = (partner: OnPartner, cat: Cat) => {
    closePicker();
    if (cat === 'evento') return setSel({ k: 'event', partner });
    const existing = onEntries.find((e) => e.partner?.id === partner.id && e.cat === cat);
    setSel(existing ? { k: 'thread', id: existing.id } : { k: 'draft', partner, cat });
  };

  /** Filtri nell'intestazione: una tipologia con la conversazione già pronta si apre direttamente */
  const onFilterFrom = (partner: OnPartner) => (cat: FilterCat) => {
    if (cat !== 'all' && cat !== 'evento') {
      const existing = onEntries.find((e) => e.partner?.id === partner.id && e.cat === cat);
      if (existing) return setSel({ k: 'thread', id: existing.id });
    }
    setSel({ k: 'person', partner, cat });
  };

  const markAllRead = async () => {
    try {
      if (mode === 'on') {
        await onGameMessagesApi.markAllRead();
        const meId = me?._id;
        queryClient.setQueryData<ThreadListResponse>([...onGameMessagesKeys.threads(), 'list'], (cur) =>
          cur && meId ? { ...cur, threads: cur.threads.map((t) => ({ ...t, unreadCount: { ...t.unreadCount, [meId]: 0 } })) } : cur
        );
      } else {
        await offGameChatApi.markAllRead();
        await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
        await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.unreadCount });
      }
      toast('Tutto segnato come letto.');
    } catch (error) {
      logger.error('Segna tutto come letto fallito:', { error });
      toast(parseError(error).getUserMessage(), 'error');
    }
  };

  const leaveGroup = async (id: string) => {
    const isEvent = onEntries.some((e) => e.id === id);
    try {
      if (isEvent) {
        await onGameMessagesApi.leaveEvent(id);
        queryClient.setQueryData<ThreadListResponse>([...onGameMessagesKeys.threads(), 'list'], (cur) =>
          cur ? { ...cur, total: Math.max(0, cur.total - 1), threads: cur.threads.filter((t) => t._id !== id) } : cur
        );
        setSel(null);
        toast("Sei uscito dall'evento.");
        return;
      }
      await offGameChatApi.leaveChat(id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
      await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.unreadCount });
      setSel(null);
      toast('Sei uscito dal gruppo.');
    } catch (error) {
      logger.error('Uscita dal gruppo fallita:', { error });
      toast(parseError(error).getUserMessage(), 'error');
    }
  };

  const setDraft = (key: string) => (value: string) => setDrafts((d) => ({ ...d, [key]: value }));
  const setSubject = (key: string) => (value: string) => setSubjects((d) => ({ ...d, [key]: value }));

  // ── elenco conversazioni (nello slot della sidebar o nella griglia ON) ─────
  const threadList = (
    <div className="thread-list" id="threads" aria-label="Cronologia conversazioni">
      {loading && <p className="no-results">Caricamento…</p>}
      {!loading && list.length === 0 && (
        <p className="no-results">{query ? 'Nessuna corrispondenza. Prova un altro nome o una parola diversa.' : 'Nessuna conversazione.'}</p>
      )}
      {list.map((e) => {
        const isSel = selectedId === e.id;
        const nameHit = !query || includesQuery(e.title, query);
        return (
          <div key={e.id} data-cat={mode === 'on' ? e.cat : 'off'} className={`thread ${isSel ? 'selected' : ''}`}>
            <button
              type="button"
              className="thread-main"
              aria-current={isSel}
              onClick={() => (e.kind === 'off' ? setSel({ k: 'chat', id: e.id }) : setSel({ k: 'thread', id: e.id }))}
            >
              <Avatar group={e.group} groupIcon={e.groupIcon ?? 'group'} name={e.title} url={e.avatar} />
              <span className="thread-copy">
                <span className="thread-top">
                  <span className="thread-name">
                    <Highlight text={e.title} q={query} />
                  </span>
                  <UnreadBadge count={e.unread} />
                </span>
                <span className="thread-subline">
                  <span className="thread-preview">
                    <Highlight text={e.preview} q={query} />
                  </span>
                </span>
                <span className="thread-stamp-row">
                  {mode === 'on' && (
                    <span className="category" title={CATS[e.cat]}>
                      <Icon name={CAT_ICON[e.cat]} />
                      {CATS[e.cat]}
                    </span>
                  )}
                  <span className="date">{stampOf(e.at, mode === 'on')}</span>
                </span>
                {query && !nameHit && (
                  <span className="match-details">
                    <span className="match-snippet">
                      <Highlight text={e.preview} q={query} />
                    </span>
                  </span>
                )}
              </span>
            </button>
            {e.canDelete && (
              <button
                type="button"
                className="iconbtn delete"
                aria-label={`${e.kind === 'on' ? "Esci dall'evento" : 'Esci dal gruppo'} ${e.title}`}
                title={e.kind === 'on' ? "Esci dall'evento" : 'Esci dal gruppo'}
                onClick={() => setConfirmLeave(e.id)}
              >
                <Icon name="trash" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );

  // ── area di lavoro ─────────────────────────────────────────────────────────
  const renderContent = (): JSX.Element => {
    if (!sel) {
      return (
        <div className="empty">
          <Icon name="mail" />
          <h2>{mode === 'on' ? 'Corrispondenza ON' : 'Messaggi OFF'}</h2>
          <p>
            Seleziona una conversazione
            <br />o scrivi un nuovo messaggio.
          </p>
        </div>
      );
    }
    if (sel.k === 'opening') {
      return (
        <div className="empty" role="status">
          <p>Apro la chat con {sel.name}…</p>
        </div>
      );
    }
    if (sel.k === 'chat') {
      return (
        <OffConversation
          key={sel.id}
          chatId={sel.id}
          draft={drafts[sel.id] ?? ''}
          onDraft={setDraft(sel.id)}
          onBack={() => setSel(null)}
          onMembers={() => setSel({ k: 'members', id: sel.id })}
          onError={(m) => toast(m, 'error')}
        />
      );
    }
    if (sel.k === 'members') {
      return <MembersPanel chatId={sel.id} onBack={() => setSel({ k: 'chat', id: sel.id })} onLeave={() => setConfirmLeave(sel.id)} />;
    }
    if (sel.k === 'group') {
      return <GroupForm onCancel={() => setSel(null)} onCreated={(id) => setSel({ k: 'chat', id })} />;
    }
    if (sel.k === 'event') {
      return (
        <EventDraft
          key={`event-${sel.partner?.id ?? 'new'}`}
          initial={sel.partner}
          draft={drafts['event-draft'] ?? ''}
          onDraft={setDraft('event-draft')}
          onCancel={() => setSel(null)}
          onCreated={(id) => setSel({ k: 'thread', id })}
          onError={(m) => toast(m, 'error')}
        />
      );
    }
    if (sel.k === 'person') {
      const items = (onData?.threads ?? [])
        .filter((t) => t.participants.some((p) => p._id === sel.partner.id))
        .map((t) => {
          const e = onEntries.find((x) => x.id === t._id);
          return { id: t._id, cat: t.category as Cat, title: t.title ?? '', preview: e?.preview ?? '', at: e?.at ?? 0, unread: e?.unread ?? 0 };
        });
      return (
        <PersonPane
          partner={sel.partner}
          cat={sel.cat}
          items={items}
          onFilter={onFilterFrom(sel.partner)}
          onOpen={(id) => setSel({ k: 'thread', id })}
          onBack={() => setSel(null)}
          onWrite={() => openOnWith(sel.partner, sel.cat === 'all' ? 'posta' : (sel.cat as Cat))}
        />
      );
    }
    const thread = sel.k === 'thread' ? ((onData?.threads ?? []).find((t) => t._id === sel.id) ?? null) : null;
    const entry = sel.k === 'thread' ? onEntries.find((e) => e.id === sel.id) : undefined;
    const partner = sel.k === 'draft' ? sel.partner : (entry?.partner ?? null);
    const key = sel.k === 'draft' ? `draft-${sel.partner.id}-${sel.cat}` : sel.id;
    return (
      <OnConversation
        key={key}
        threadId={sel.k === 'thread' ? sel.id : null}
        thread={thread}
        partner={partner}
        initialCat={sel.k === 'draft' ? sel.cat : 'posta'}
        draft={drafts[key] ?? ''}
        onDraft={setDraft(key)}
        subject={subjects[key] ?? ''}
        onSubject={setSubject(key)}
        onBack={() => setSel(null)}
        onFilter={partner ? onFilterFrom(partner) : () => undefined}
        onOpenThread={(id) => setSel({ k: 'thread', id })}
        onNewEvent={() => setSel({ k: 'event', partner })}
        onError={(m) => toast(m, 'error')}
      />
    );
  };

  return (
    <>
      <div className="body" data-mobile-view={mobileView} hidden={false}>
        <aside className="sidebar" id="message-sidebar">
          <div className="sheet-switch">
            <nav className="mode" aria-label="Tipo di messaggistica">
              {(['off', 'on'] as const).map((m) => (
                <button key={m} type="button" className={mode === m ? 'active' : ''} onClick={() => switchMode(m)}>
                  {m === 'off' ? 'OFF' : 'ON'} GAME
                  <UnreadBadge count={m === 'off' ? offUnread : onUnread} extra="mode-unread" />
                </button>
              ))}
            </nav>
            <button
              type="button"
              className="message-guide-trigger"
              aria-label="Guida alle tipologie di messaggio"
              hidden={mode !== 'on'}
              onClick={() => guideRef.current?.showModal()}
            >
              ?
            </button>
          </div>
          <div className="side-head">
            <div className="commands">
              <button
                type="button"
                className="btn primary"
                aria-expanded={pickerOpen}
                aria-controls="recipient-picker"
                onClick={() => (pickerOpen ? closePicker() : setPickerOpen(true))}
              >
                <Icon name="pen" /> Scrivi MP
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  closePicker();
                  setSel(mode === 'on' ? { k: 'event', partner: null } : { k: 'group' });
                }}
              >
                <Icon name={mode === 'on' ? 'event' : 'group'} /> {mode === 'on' ? 'Nuovo evento' : 'Crea gruppo'}
              </button>
            </div>
            <div className="archive-search">
              <div className="archive-field">
                <input
                  id="archivequery"
                  type="search"
                  placeholder="Cerca per nome o nel testo"
                  aria-label="Cerca personaggi o parole nei messaggi"
                  autoComplete="off"
                  value={queries[mode]}
                  onChange={(e) => setQueries((q) => ({ ...q, [mode]: e.target.value }))}
                />
                {queries[mode] && (
                  <button type="button" className="iconbtn" onClick={() => setQueries((q) => ({ ...q, [mode]: '' }))} aria-label="Cancella ricerca">
                    ×
                  </button>
                )}
              </div>
              <span className="archive-count" aria-live="polite" hidden={!query}>
                {list.length} {list.length === 1 ? 'conversazione' : 'conversazioni'}
              </span>
            </div>
            {(mode === 'off' ? offUnread : onUnread) > 0 && (
              <div className="commands mark-all-read">
                <button type="button" className="btn" onClick={() => void markAllRead()}>
                  Segna tutto come letto
                </button>
              </div>
            )}
            {pickerOpen && (
              <section className="inline-recipient" id="recipient-picker" aria-labelledby="recipient-label">
                <div className="inline-recipient-head">
                  <label className="field-label" id="recipient-label" htmlFor="recipient-search">
                    Destinatario
                  </label>
                  <button type="button" className="iconbtn recipient-dismiss" onClick={closePicker} aria-label="Chiudi ricerca destinatario">
                    ×
                  </button>
                </div>
                {!picked && (
                  <>
                    <input
                      className="field"
                      id="recipient-search"
                      type="search"
                      placeholder="Cerca per nome o cognome…"
                      autoComplete="off"
                      autoFocus
                      value={pickerTerm}
                      onChange={(e) => setPickerTerm(e.target.value)}
                    />
                    <div className="recipient-results" aria-live="polite">
                      {pickerTerm.trim() &&
                        (people.length ? (
                          people.map((c) => (
                            <button key={c._id} type="button" className="recipient-option" onClick={() => void chooseRecipient(c)}>
                              <Avatar small name={c.name} url={c.avatar} />
                              <span>{mode === 'off' ? firstName(c.name) : [c.name, c.surname].filter(Boolean).join(' ')}</span>
                            </button>
                          ))
                        ) : (
                          <p className="no-results">Nessun personaggio trovato.</p>
                        ))}
                    </div>
                  </>
                )}
                {picked && (
                  <div className="recipient-category-step">
                    <div className="recipient-selected">
                      <strong>{picked.name}</strong>
                      <button type="button" className="iconbtn" onClick={() => setPicked(null)} aria-label="Cambia destinatario">
                        ×
                      </button>
                    </div>
                    <label htmlFor="recipient-category" className="field-label">
                      Tipologia
                    </label>
                    <select
                      className="field"
                      id="recipient-category"
                      aria-label="Tipologia di messaggio"
                      defaultValue=""
                      onChange={(e) => e.target.value && openOnWith(picked, e.target.value as Cat)}
                    >
                      <option value="">Seleziona…</option>
                      {(Object.keys(CATS) as Cat[]).map((k) => (
                        <option key={k} value={k}>
                          {CATS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </section>
            )}
          </div>
          <div className="index-slot" id="index-slot" hidden={overview}>
            {!overview && threadList}
          </div>
        </aside>

        <main className="workspace" aria-label="Archivio e lettura dei messaggi">
          <section className="archive-page" id="archive-page" aria-label="Archivio della corrispondenza" hidden={!overview}>
            <div className="archive-filter-head">
              <h2>Corrispondenza</h2>
              <div id="archive-filter-controls">
                <FilterBar active={filter} onPick={setFilter} label="Filtra corrispondenza ON" />
              </div>
            </div>
            <div className="archive-slot" id="archive-slot">
              {overview && threadList}
            </div>
          </section>
          <section className="content" id="content" hidden={overview}>
            {!overview && renderContent()}
          </section>
        </main>
      </div>

      <dialog className="confirm" ref={confirmRef} onClose={() => setConfirmLeave(null)}>
        <h2>Conferma</h2>
        <p>{confirmLeave && onEntries.some((e) => e.id === confirmLeave) ? "Vuoi uscire da questo evento? Gli altri partecipanti continueranno a vederlo." : 'Vuoi uscire da questo gruppo?'}</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={() => setConfirmLeave(null)}>
            Annulla
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              const id = confirmLeave;
              setConfirmLeave(null);
              if (id) void leaveGroup(id);
            }}
          >
            Conferma
          </button>
        </div>
      </dialog>

      <dialog className="confirm message-guide" ref={guideRef} aria-labelledby="message-guide-title">
        <div className="dialog-heading">
          <h2 id="message-guide-title">Tipologie di messaggio</h2>
          <button type="button" className="message-guide-close" onClick={() => guideRef.current?.close()} aria-label="Chiudi guida">
            ×
          </button>
        </div>
        <ul className="message-guide-list">
          <li>
            <span aria-hidden="true"><Icon name="mail" /></span>
            <div><h3>Posta</h3><p>Lettere, biglietti e comunicazioni scritte fra PG.</p></div>
          </li>
          <li>
            <span aria-hidden="true"><Icon name="phone" /></span>
            <div><h3>Telefonata</h3><p>Conversazioni telefoniche riportate in forma testuale.</p></div>
          </li>
          <li>
            <span aria-hidden="true"><Icon name="event" /></span>
            <div>
              <h3>Evento</h3>
              <p>
                Riassunto o seguito di giocate concluse in chat, oppure passaggi da background. Ogni evento ha una conversazione autonoma. È
                l’unica tipologia ON che ammette più destinatari. Forma riassuntiva, preferibilmente indiretta; ammessi brevi passaggi di
                parlato, non azioni di gioco.
              </p>
            </div>
          </li>
        </ul>
      </dialog>
    </>
  );
}
