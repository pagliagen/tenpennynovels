/**
 * Conversazioni del popup Messaggi: registro OFF, lettere ON e pagina per PG.
 * DOM e classi identici al prototipo (CSS in MessagesWindow.module.scss).
 */

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { useOffGameChat, useSendOffGameMessage } from '@/hooks/useOffGameChat';
import { useOnGameThread, useReplyOnGameThread, useSendOnGameMessage } from '@/hooks/useOnGameMessages';
import type { OnGameThread } from '@/lib/api/onGameMessages';
import { queryKeys } from '@/lib/api/queryClient';
import { includesQuery, stripFormatting } from '@/lib/messages/messageFormat';
import { useAuthStore } from '@/store/authStore';

import { Composer } from './Composer';
import { dayKey, firstName, fullDate, hhmm, stampOf } from './format';
import { Avatar, CATS, CAT_ICON, FILTER_ORDER, Icon, UnreadBadge, type Cat, type FilterCat } from './icons';
import { MessageText } from './MessageText';

export function FilterBar({
  active,
  onPick,
  local = false,
  label
}: {
  active: FilterCat;
  onPick: (cat: FilterCat) => void;
  local?: boolean;
  label: string;
}): JSX.Element {
  return (
    <nav className={`filter-bar ${local ? 'local-filter-bar' : ''}`.trim()} aria-label={label}>
      {FILTER_ORDER.map((c) => (
        <button
          key={c}
          type="button"
          className={`filter-btn ${active === c ? 'active' : ''}`}
          aria-pressed={active === c}
          aria-label={c === 'all' ? 'Tutte le tipologie' : undefined}
          title={c === 'all' ? 'Tutte le tipologie' : undefined}
          onClick={() => onPick(c)}
        >
          {c === 'all' ? <Icon name="filter" /> : CATS[c]}
        </button>
      ))}
    </nav>
  );
}

function SearchRow({
  query,
  onChange,
  count
}: {
  query: string;
  onChange: (value: string) => void;
  count?: number;
}): JSX.Element {
  return (
    <div className="conversation-search" id="chatsearch">
      <input
        id="query"
        className="field"
        type="search"
        placeholder="Cerca nella conversazione"
        aria-label="Cerca nella conversazione"
        autoComplete="off"
        value={query}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="date" id="search-count" hidden={!query}>
        {count ?? 0} risultati
      </span>
      {query && (
        <button type="button" className="iconbtn" onClick={() => onChange('')} aria-label="Cancella ricerca">
          ×
        </button>
      )}
    </div>
  );
}

function downloadText(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ten-Penny-${fileName.replace(/[^\p{L}\p{N}-]+/gu, '-')}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Scorre in fondo solo se eri già in fondo (o se l'ultimo messaggio è tuo, o all'apertura): chi rilegge
 * la storia non viene riportato giù da un messaggio in arrivo, che invece conta in `unseen`.
 */
function useStickToBottom(count: number, searching: boolean, lastIsMine: boolean, resetKey: string) {
  const ref = useRef<HTMLDivElement | null>(null);
  const nearBottom = useRef(true);
  const prevCount = useRef(0);
  const [unseen, setUnseen] = useState(0);

  useEffect(() => {
    prevCount.current = 0;
    nearBottom.current = true;
    setUnseen(0);
  }, [resetKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      if (nearBottom.current) setUnseen(0);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [resetKey]);

  useEffect(() => {
    const el = ref.current;
    const added = count - prevCount.current;
    const first = prevCount.current === 0;
    prevCount.current = count;
    if (!el || searching) return;
    if (first || nearBottom.current || lastIsMine) {
      el.scrollTop = el.scrollHeight;
      setUnseen(0);
    } else if (added > 0) {
      setUnseen((u) => u + added);
    }
  }, [count, searching, lastIsMine]);

  const jump = () => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
    setUnseen(0);
  };
  return { ref, unseen, jump };
}

function NewMessagesBar({ count, onJump }: { count: number; onJump: () => void }): JSX.Element | null {
  if (count <= 0) return null;
  return (
    <button type="button" className="jump-new" onClick={onJump} aria-live="polite">
      {count === 1 ? '1 nuovo messaggio' : `${count} nuovi messaggi`} ↓
    </button>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// OFF
// ────────────────────────────────────────────────────────────────────────────

export function OffConversation({
  chatId,
  draft,
  onDraft,
  onBack,
  onMembers,
  onError
}: {
  chatId: string;
  draft: string;
  onDraft: (value: string) => void;
  onBack: () => void;
  onMembers: () => void;
  onError: (message: string) => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.selectedCharacter);
  const { data, isLoading, error } = useOffGameChat(chatId);
  const send = useSendOffGameMessage();
  const [query, setQuery] = useState('');

  // Aprire la chat la segna come letta: si riallineano elenco e badge
  const loaded = !!data;
  useEffect(() => {
    if (!loaded) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.unreadCount });
  }, [loaded, chatId, queryClient]);

  const messages = useMemo(() => data?.messages ?? [], [data?.messages]);
  const shown = useMemo(() => messages.filter((m) => includesQuery(m.content, query)), [messages, query]);
  const lastOff = messages[messages.length - 1];
  const { ref: scrollRef, unseen, jump } = useStickToBottom(messages.length, !!query, lastOff?.senderId === me?._id, chatId);

  const isGroup = data?.chat.type === 'group';
  const title = isGroup ? data?.chat.name || 'Gruppo' : firstName(data?.chat.participants[0]?.name ?? 'Chat');
  const other = data?.chat.participants[0];

  const doSend = () => {
    const text = draft.trim();
    if (!text || send.isPending) return;
    // Il messaggio compare subito («invio…»); se fallisce torna nel compositore
    onDraft('');
    send.mutate(
      { chatId, payload: { content: text } },
      {
        onError: () => {
          onDraft(text);
          onError('Messaggio non inviato. Riprova.');
        }
      }
    );
  };

  const download = () => {
    if (!data || messages.length === 0) {
      onError('La cronologia è vuota.');
      return;
    }
    const head = [title, ...(isGroup ? [`Partecipanti: ${data.chat.participants.map((p) => p.name).join(', ')}`] : [])];
    const body = messages.map(
      (m) => `${stampOf(new Date(m.timestamp).getTime(), false)} · ${m.senderName ?? 'Sistema'}\n${stripFormatting(m.content)}`
    );
    downloadText(title, [...head, ...body].join('\n\n'));
  };

  return (
    <>
      <div className="conversation-head">
        <button type="button" className="iconbtn back-mobile" onClick={onBack} aria-label="Torna alle conversazioni" title="Torna alle conversazioni">
          <Icon name="back" />
        </button>
        <Avatar group={!!isGroup} name={title} url={isGroup ? data?.chat.avatar : other?.avatar} />
        <div className="head-info">
          <h2>{title}</h2>
        </div>
        <div className="head-controls">
          {isGroup && (
            <div className="head-filter-line">
              <button type="button" className="iconbtn" onClick={onMembers} aria-label="Gestisci gruppo" title="Gestisci gruppo">
                <Icon name="group" />
              </button>
            </div>
          )}
          <SearchRow query={query} onChange={setQuery} count={shown.length} />
        </div>
      </div>
      {isGroup && data && (
        <div className="conversation-participants" aria-label="Partecipanti alla conversazione">
          <span className="participants-label">Partecipanti</span>
          <div className="participant-names">
            {[...data.chat.participants.map((p) => p.name), `${me?.name ?? ''} (tu)`].map((n, i, all) => (
              <span key={`${n}-${i}`}>
                <span className="participant-name">{n}</span>
                {i < all.length - 1 && <span className="participant-divider" aria-hidden="true"> · </span>}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="scroll" id="messages" ref={scrollRef}>
        {isLoading && <p className="no-results">Caricamento messaggi…</p>}
        {error && <p className="no-results">Errore nel caricamento dei messaggi.</p>}
        {!isLoading && !error && shown.length === 0 && (
          <p className="no-results">{query ? 'Nessun messaggio corrispondente.' : 'La conversazione è appena iniziata.'}</p>
        )}
        {shown.map((m, i) => {
          const at = new Date(m.timestamp).getTime();
          const prev = shown[i - 1];
          const own = m.senderId === me?._id;
          const name = own ? `Tu · ${firstName(me?.name ?? '')}` : firstName(m.senderName ?? 'Sistema');
          return (
            <div key={m._id}>
              {(i === 0 || (prev && dayKey(at) !== dayKey(new Date(prev.timestamp).getTime()))) && (
                <div className="date-line">{fullDate(at, false)}</div>
              )}
              <article className={`message ${own ? 'own' : ''} ${m.pending ? 'pending' : ''}`.trim()}>
                <Avatar small name={name} url={own ? me?.avatar : m.senderAvatar} />
                <div className="bubble">
                  <div className="bubble-head">
                    <span>{name}</span>
                    <span className="bubble-tools">{m.pending ? 'invio…' : hhmm(at)}</span>
                  </div>
                  <div className="bubble-body">
                    <MessageText text={m.content} query={query} />
                  </div>
                </div>
              </article>
            </div>
          );
        })}
      </div>
      <NewMessagesBar count={unseen} onJump={jump} />
      <Composer value={draft} onChange={onDraft} onSend={doSend} onDownload={download} onError={onError} maxLength={2000} />
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// ON
// ────────────────────────────────────────────────────────────────────────────

export interface OnPartner {
  id: string;
  name: string;
  avatar?: string | undefined;
}

const idOf = (sender: { _id: string } | string): string => (typeof sender === 'string' ? sender : sender._id);

export const fullNameOf = (c: { name: string; surname?: string | undefined }): string =>
  [c.name, c.surname].filter(Boolean).join(' ');

/** Tipologie scrivibili da una conversazione a coppia (l'evento apre il suo modulo) */
const WRITABLE: Cat[] = ['posta', 'telefonata', 'evento'];

export function OnConversation({
  threadId,
  thread,
  partner,
  initialCat,
  draft,
  onDraft,
  subject,
  onSubject,
  onBack,
  onFilter,
  onOpenThread,
  onNewEvent,
  onError
}: {
  /** Assente quando la conversazione non esiste ancora (prima lettera) */
  threadId: string | null;
  thread: OnGameThread | null;
  /** Interlocutore (assente negli eventi) */
  partner: OnPartner | null;
  initialCat: Cat;
  draft: string;
  onDraft: (value: string) => void;
  subject: string;
  onSubject: (value: string) => void;
  onBack: () => void;
  onFilter: (cat: FilterCat) => void;
  onOpenThread: (threadId: string) => void;
  onNewEvent: () => void;
  onError: (message: string) => void;
}): JSX.Element {
  const me = useAuthStore((s) => s.selectedCharacter);
  const { data, isLoading, error } = useOnGameThread(threadId);
  const send = useSendOnGameMessage();
  const replyTo = useReplyOnGameThread();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<Cat>(thread?.category ?? initialCat);
  // L'elenco può arrivare dopo l'apertura (appena creata la conversazione): si riallinea alla sua tipologia
  const threadCat = thread?.category;
  useEffect(() => {
    if (threadCat) setCat(threadCat);
  }, [threadCat]);

  const isEvent = (thread?.category ?? cat) === 'evento';
  const title = isEvent ? (thread?.title ?? 'Evento') : (partner?.name ?? 'Corrispondenza');
  const kind = thread?.category ?? cat;
  const people = data?.thread.participants ?? thread?.participants ?? [];

  const messages = useMemo(() => data?.messages ?? [], [data?.messages]);
  const shown = useMemo(
    () => messages.filter((m) => includesQuery(m.content, query) || includesQuery(m.subject ?? '', query)),
    [messages, query]
  );
  const lastOn = messages[messages.length - 1];
  const { ref: scrollRef, unseen, jump } = useStickToBottom(
    messages.length,
    !!query,
    !!lastOn && idOf(lastOn.senderId) === me?._id,
    threadId ?? `draft-${partner?.id ?? ''}`
  );
  const pending = send.isPending || replyTo.isPending;
  // Solo i personaggi approvati scrivono in ON (il server risponde 403 alle bozze): meglio dirlo prima
  const canWrite = me?.playerStatus === 'approved';

  const nameOf = (id: string): string => {
    if (id === me?._id) return [me?.name, (me as { surname?: string } | null)?.surname].filter(Boolean).join(' ');
    const p = people.find((x) => x._id === id);
    return p ? fullNameOf(p) : (partner?.name ?? 'Sconosciuto');
  };
  const avatarOf = (id: string): string | null | undefined =>
    id === me?._id ? me?.avatar : people.find((x) => x._id === id)?.avatar;

  const doSend = () => {
    const text = draft.trim();
    if (!text || pending || !canWrite) return;
    const sub = subject.trim();
    const clear = () => {
      onDraft('');
      onSubject('');
    };
    const restore = () => {
      onDraft(text);
      onSubject(sub);
    };
    const failed = (err?: unknown) => {
      restore();
      const code = (err as { response?: { data?: { code?: string } } } | undefined)?.response?.data?.code;
      onError(
        code === 'INSUFFICIENT_GAMEPLAY_PERMISSIONS'
          ? 'In ON possono scrivere solo i personaggi approvati.'
          : 'Messaggio non inviato. Riprova.'
      );
    };
    const sameThread = thread && thread.category === cat;
    if (sameThread && threadId) {
      // Il messaggio compare subito («invio…»); se fallisce torna nel compositore
      clear();
      replyTo.mutate({ threadId, content: text, ...(sub ? { subject: sub } : {}) }, { onError: failed });
      return;
    }
    if (!partner) return failed();
    // Tipologia diversa dalla conversazione aperta: scrive nella conversazione di quella tipologia
    send.mutate(
      { category: cat, recipientIds: [partner.id], content: text, ...(sub ? { subject: sub } : {}) },
      {
        onSuccess: (res) => {
          clear();
          if (res.threadId !== threadId) onOpenThread(res.threadId);
        },
        onError: failed
      }
    );
  };

  const download = () => {
    if (messages.length === 0) {
      onError('La cronologia è vuota.');
      return;
    }
    const body = messages.map(
      (m) =>
        `${stampOf(new Date(m.sentAt).getTime(), true)} · ${nameOf(idOf(m.senderId))} · ${CATS[m.category]}${m.subject ? ` · ${m.subject}` : ''}\n${stripFormatting(m.content)}`
    );
    downloadText(title, [title, CATS[kind], ...body].join('\n\n'));
  };

  const fields = isEvent ? undefined : (
    <div className="on-compose-fields">
      <select
        className="field"
        id="composecategory"
        aria-label="Tipologia di messaggio"
        value={cat}
        onChange={(e) => {
          const next = e.target.value as Cat;
          if (next === 'evento') return onNewEvent();
          setCat(next);
        }}
      >
        {WRITABLE.map((k) => (
          <option key={k} value={k}>
            {CATS[k]}
          </option>
        ))}
      </select>
      <input
        id="composesubject"
        className="field"
        aria-label="Oggetto"
        placeholder="Oggetto (facoltativo)"
        value={subject}
        onChange={(e) => onSubject(e.target.value)}
      />
    </div>
  );

  return (
    <>
      <div className="conversation-head">
        <button type="button" className="iconbtn back-mobile" onClick={onBack} aria-label="Archivio completo" title="Archivio completo">
          <Icon name="back" />
        </button>
        <Avatar group={isEvent} groupIcon="event" name={title} url={partner?.avatar} />
        <div className="head-info">
          <h2 title={title}>{title}</h2>
          <p className="thread-kind">{CATS[kind]}</p>
        </div>
        <div className="head-controls">
          {!isEvent && (
            <div className="head-filter-line">
              <div className="local-filter-stack">
                <FilterBar local active={kind} onPick={onFilter} label={`Tipologie di messaggi con ${title}`} />
              </div>
            </div>
          )}
          <SearchRow query={query} onChange={setQuery} count={shown.length} />
        </div>
      </div>
      {isEvent && (
        <div className="conversation-participants" aria-label="Partecipanti all'evento">
          <span className="participants-label">Partecipanti</span>
          <div className="participant-names">
            {people.map((p, i) => (
              <span key={p._id}>
                <span className="participant-name">{p._id === me?._id ? `${fullNameOf(p)} (tu)` : fullNameOf(p)}</span>
                {i < people.length - 1 && <span className="participant-divider" aria-hidden="true"> · </span>}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="scroll" id="messages" ref={scrollRef}>
        {threadId && isLoading && <p className="no-results">Caricamento corrispondenza…</p>}
        {threadId && error && <p className="no-results">Errore nel caricamento della corrispondenza.</p>}
        {!isLoading && shown.length === 0 && (
          <p className="no-results">{query ? 'Nessun messaggio corrispondente.' : 'La conversazione è appena iniziata.'}</p>
        )}
        {shown.map((m, i) => {
          const at = new Date(m.sentAt).getTime();
          const prev = shown[i - 1];
          const senderId = idOf(m.senderId);
          const own = senderId === me?._id;
          const author = nameOf(senderId);
          return (
            <div key={m._id}>
              {(i === 0 || (prev && dayKey(at) !== dayKey(new Date(prev.sentAt).getTime()))) && (
                <div className="date-line">{fullDate(at, true)}</div>
              )}
              <article className={`letter ${isEvent ? 'event-message' : ''} ${own ? 'own' : ''} ${m.pending ? 'pending' : ''}`.replace(/\s+/g, ' ').trim()} aria-label={author}>
                <div className="letter-main">
                  <div className="letter-head">
                    <Avatar small name={author} url={avatarOf(senderId)} />
                    <span className="letter-author">{author}</span>
                    <div className="letter-meta">
                      <span className="kind">
                        <Icon name={CAT_ICON[m.category]} />
                        {CATS[m.category]} · {m.pending ? 'invio…' : hhmm(at)}
                      </span>
                    </div>
                  </div>
                  {m.subject && !isEvent && <h3 className="letter-subject">{m.subject}</h3>}
                  <div className="bubble-body">
                    <MessageText text={m.content} query={query} />
                  </div>
                </div>
              </article>
            </div>
          );
        })}
      </div>
      <NewMessagesBar count={unseen} onJump={jump} />
      <Composer
        fields={fields}
        value={draft}
        onChange={onDraft}
        onSend={doSend}
        onDownload={download}
        disabled={pending || !canWrite}
        placeholder={canWrite ? 'Scrivi un messaggio…' : 'Potrai scrivere in ON quando il tuo personaggio sarà approvato.'}
        onError={onError}
      />
    </>
  );
}

export interface PersonItem {
  id: string;
  cat: Cat;
  title: string;
  preview: string;
  at: number;
  unread: number;
}

/** Corrispondenza con un PG filtrata per tipologia: elenco delle sue conversazioni */
export function PersonPane({
  partner,
  cat,
  items,
  onFilter,
  onOpen,
  onBack,
  onWrite
}: {
  partner: OnPartner;
  cat: FilterCat;
  items: PersonItem[];
  onFilter: (cat: FilterCat) => void;
  onOpen: (threadId: string) => void;
  onBack: () => void;
  onWrite: () => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const shown = items.filter((it) => (cat === 'all' || it.cat === cat) && (includesQuery(it.preview, query) || includesQuery(it.title, query)));
  return (
    <>
      <div className="conversation-head">
        <button type="button" className="iconbtn back-mobile" onClick={onBack} aria-label="Archivio completo" title="Archivio completo">
          <Icon name="back" />
        </button>
        <Avatar name={partner.name} url={partner.avatar} />
        <div className="head-info">
          <h2>{partner.name}</h2>
          <p className="thread-kind">{cat === 'all' ? 'Corrispondenza' : CATS[cat]}</p>
        </div>
        <div className="head-controls">
          <div className="head-filter-line">
            <FilterBar local active={cat} onPick={onFilter} label={`Tipologie di messaggi con ${partner.name}`} />
          </div>
          <SearchRow query={query} onChange={setQuery} count={shown.length} />
        </div>
      </div>
      <div className="scroll local-thread-results" id="local-thread-results">
        {shown.length ? (
          shown.map((it) => (
            <button key={it.id} type="button" className="local-thread" onClick={() => onOpen(it.id)}>
              <Icon name={CAT_ICON[it.cat]} />
              <span className="local-thread-copy">
                <strong>
                  {it.cat === 'evento' ? it.title : CATS[it.cat]}
                  <UnreadBadge count={it.unread} extra="local-unread" />
                </strong>
                <span>{stripFormatting(it.preview).replace(/\s+/g, ' ')}</span>
              </span>
              <time>{stampOf(it.at, true)}</time>
            </button>
          ))
        ) : (
          <p className="no-results">{query ? 'Nessun risultato.' : 'Nessuna comunicazione di questo tipo.'}</p>
        )}
      </div>
      {cat !== 'all' && (
        <div className="local-pane-actions">
          <button type="button" className="btn" onClick={onWrite}>
            {cat === 'evento' ? 'Nuovo evento' : 'Scrivi messaggio'}
          </button>
        </div>
      )}
    </>
  );
}
