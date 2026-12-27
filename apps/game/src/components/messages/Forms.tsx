/**
 * Form del popup Messaggi: «Crea gruppo» e «Gestisci gruppo» (modo OFF).
 * Foto del gruppo e rimozione di singoli partecipanti non sono nel backend:
 * qui non compaiono.
 */

'use client';

import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useCreateOffGameChatAndSync, useOffGameChat } from '@/hooks/useOffGameChat';
import { useSendOnGameMessage } from '@/hooks/useOnGameMessages';
import { parseError } from '@common/errors';
import { offGameChatApi } from '@/lib/api/offGameChat';
import { queryKeys } from '@/lib/api/queryClient';
import { charactersApi, type CharacterListItem } from '@/lib/api/characters';
import { logger } from '@common/logger';
import { useAuthStore } from '@/store/authStore';

import { firstName } from './format';
import { Composer } from './Composer';
import { Avatar, Icon } from './icons';

const MAX_GROUP_RECIPIENTS = 5;

export function useDirectorySearch(term: string, enabled: boolean): CharacterListItem[] {
  const me = useAuthStore((s) => s.selectedCharacter?._id);
  const [q, setQ] = useState('');
  // Una richiesta ogni pausa di digitazione, non una per tasto
  useEffect(() => {
    const id = setTimeout(() => setQ(term.trim()), 250);
    return () => clearTimeout(id);
  }, [term]);
  const { data } = useQuery({
    queryKey: ['characters', 'directory', q],
    queryFn: () => charactersApi.getDirectory(1, 25, q || undefined),
    staleTime: 5 * 60 * 1000,
    enabled: enabled && q.length > 0
  });
  return (data?.data.characters ?? []).filter((c) => c._id !== me);
}

export function GroupForm({
  onCancel,
  onCreated
}: {
  onCancel: () => void;
  onCreated: (chatId: string) => void;
}): JSX.Element {
  const { createAndSync, isPending } = useCreateOffGameChatAndSync();
  const [name, setName] = useState('');
  const [term, setTerm] = useState('');
  const [chosen, setChosen] = useState<CharacterListItem[]>([]);
  const [error, setError] = useState('');
  const matches = useDirectorySearch(term, true).filter((c) => !chosen.some((x) => x._id === c._id));

  const create = async () => {
    if (chosen.length < 2) return setError('Seleziona almeno due destinatari.');
    if (!name.trim()) return setError('Inserisci un nome.');
    setError('');
    try {
      const id = await createAndSync({ type: 'group', name: name.trim(), participants: chosen.map((c) => c._id) });
      if (id) onCreated(id);
      else onCancel();
    } catch (err) {
      logger.error('Creazione gruppo fallita:', { err });
      setError(parseError(err).getUserMessage());
    }
  };

  return (
    <>
      <div className="conversation-head">
        <div className="head-info">
          <h2>Crea gruppo</h2>
        </div>
        <button type="button" className="iconbtn" onClick={onCancel} aria-label="Annulla">
          ×
        </button>
      </div>
      <div className="form-area">
        <div className="form-grid">
          <div>
            <label htmlFor="groupname">Nome del gruppo</label>
            <input id="groupname" className="field" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder="Nome del gruppo" />
          </div>
          <div>
            <label htmlFor="personsearch">Aggiungi partecipanti (max {MAX_GROUP_RECIPIENTS})</label>
            <input id="personsearch" className="field" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Cerca personaggio…" autoComplete="off" />
            <div className="person-picker" style={{ marginTop: 7 }}>
              {term.trim() &&
                (matches.length ? (
                  matches.map((c) => (
                    <button
                      key={c._id}
                      type="button"
                      className="person-choice"
                      disabled={chosen.length >= MAX_GROUP_RECIPIENTS}
                      onClick={() => setChosen((list) => [...list, c])}
                    >
                      <Avatar small name={c.name} url={c.avatar} />
                      <span>{c.name}</span>
                    </button>
                  ))
                ) : (
                  <p className="status">Nessun altro personaggio trovato.</p>
                ))}
            </div>
            <div className="members" style={{ marginTop: 8 }}>
              {chosen.map((c) => (
                <div className="member" key={c._id}>
                  <Avatar small name={c.name} url={c.avatar} />
                  <span>{c.name}</span>
                  <button type="button" className="iconbtn" onClick={() => setChosen((list) => list.filter((x) => x._id !== c._id))} aria-label={`Rimuovi ${c.name}`}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="form-error" role="alert">
            {error}
          </div>
          <div className="form-actions">
            <button type="button" className="btn primary" onClick={create} disabled={isPending}>
              Crea gruppo
            </button>
            <button type="button" className="btn" onClick={onCancel}>
              Annulla
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function MembersPanel({
  chatId,
  onBack,
  onLeave
}: {
  chatId: string;
  onBack: () => void;
  onLeave: () => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.selectedCharacter);
  const { data } = useOffGameChat(chatId);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const chat = data?.chat;
  const title = chat?.name || 'Gruppo';
  const isAdmin = !!me && !!chat?.admins?.includes(me._id);
  const creatorId = chat?.createdBy;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chats });
    await queryClient.invalidateQueries({ queryKey: queryKeys.offGameChat.chat(chatId) });
  };

  const run = async (action: () => Promise<unknown>, what: string) => {
    setError('');
    setBusy(true);
    try {
      await action();
      await refresh();
    } catch (err) {
      logger.error(`${what} fallita:`, { err });
      setError(parseError(err).getUserMessage());
    } finally {
      setBusy(false);
    }
  };

  const rename = () => {
    const next = name.trim();
    if (!next) return setError('Inserisci un nome.');
    void run(async () => {
      await offGameChatApi.updateChatName(chatId, next);
      setName('');
    }, 'Rinomina gruppo');
  };

  const roleOf = (id: string): string => (id === creatorId ? 'creatore' : chat?.admins?.includes(id) ? 'admin' : '');

  return (
    <>
      <div className="conversation-head">
        <button type="button" className="iconbtn" onClick={onBack} aria-label="Torna alla conversazione" title="Torna alla conversazione">
          <Icon name="back" />
        </button>
        <Avatar group name={title} url={chat?.avatar} />
        <div className="head-info">
          <h2>Gestisci gruppo</h2>
          <p>{title}</p>
        </div>
      </div>
      <div className="form-area">
        <h2>Partecipanti</h2>
        <p>{isAdmin ? 'Come admin puoi cambiare nome e foto e rimuovere partecipanti.' : 'Puoi consultare i partecipanti e uscire dal gruppo.'}</p>
        <div className="members">
          {(chat?.participants ?? []).map((p) => (
            <div className="member" key={p._id}>
              <Avatar small name={p.name} url={p.avatar} />
              <span>
                {firstName(p.name)}
                {roleOf(p._id) && <small> · {roleOf(p._id)}</small>}
              </span>
              {isAdmin && p._id !== me?._id && (
                <button
                  type="button"
                  className="iconbtn"
                  disabled={busy}
                  onClick={() => void run(() => offGameChatApi.removeMember(chatId, p._id), 'Rimozione partecipante')}
                  aria-label={`Rimuovi ${p.name}`}
                  title="Rimuovi dal gruppo"
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <div className="member">
            <Avatar small name={me?.name ?? ''} url={me?.avatar} />
            <span>
              {firstName(me?.name ?? '')} (tu){roleOf(me?._id ?? '') && <small> · {roleOf(me?._id ?? '')}</small>}
            </span>
          </div>
        </div>
        {isAdmin && (
          <div className="form-grid" style={{ marginTop: 24 }}>
            <div>
              <label htmlFor="editname">Nome del gruppo</label>
              <input id="editname" className="field" value={name} placeholder={title} maxLength={50} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <span className="field-label">Foto del gruppo</span>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void run(() => offGameChatApi.updateChatAvatar(chatId, file), 'Caricamento foto');
                }}
              />
              <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Icon name="image" /> {chat?.avatar ? 'Cambia foto' : 'Carica foto'}
              </button>
            </div>
          </div>
        )}
        <div className="form-grid" style={{ marginTop: 16 }}>
          <div className="form-error" role="alert">
            {error}
          </div>
          <div className="form-actions">
            {isAdmin && (
              <button type="button" className="btn primary" disabled={busy} onClick={rename}>
                Salva nome
              </button>
            )}
            <button type="button" className="btn danger" onClick={onLeave}>
              Esci dal gruppo
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

const MAX_EVENT_PEOPLE = 7; // oltre all'autore: il server accetta 8 in tutto

/** Nuovo evento: titolo, partecipanti e primo messaggio. Ogni evento è una conversazione a sé. */
export function EventDraft({
  initial,
  draft,
  onDraft,
  onCancel,
  onCreated,
  onError
}: {
  initial: { id: string; name: string; avatar?: string | undefined } | null;
  draft: string;
  onDraft: (value: string) => void;
  onCancel: () => void;
  onCreated: (threadId: string) => void;
  onError: (message: string) => void;
}): JSX.Element {
  const send = useSendOnGameMessage();
  const [title, setTitle] = useState('');
  const [term, setTerm] = useState('');
  const [chosen, setChosen] = useState<Array<{ _id: string; name: string; surname?: string | undefined; avatar?: string | undefined }>>(
    initial ? [{ _id: initial.id, name: initial.name, avatar: initial.avatar }] : []
  );
  const [error, setError] = useState('');
  const matches = useDirectorySearch(term, true).filter((c) => !chosen.some((x) => x._id === c._id));

  const create = () => {
    if (!title.trim()) return setError("Inserisci il titolo dell'evento.");
    if (chosen.length === 0) return setError('Aggiungi almeno un partecipante.');
    if (!draft.trim()) return setError('Scrivi il primo messaggio.');
    setError('');
    send.mutate(
      { category: 'evento', recipientIds: chosen.map((c) => c._id), title: title.trim(), content: draft.trim() },
      {
        onSuccess: (res) => {
          onDraft('');
          onCreated(res.threadId);
        },
        onError: (err) => {
          logger.error('Creazione evento fallita:', { err });
          onError(parseError(err).getUserMessage());
        }
      }
    );
  };

  return (
    <>
      <div className="conversation-head">
        <div className="head-info">
          <h2>Nuovo evento</h2>
          <p className="thread-kind">Evento</p>
        </div>
        <button type="button" className="iconbtn" onClick={onCancel} aria-label="Annulla">
          ×
        </button>
      </div>
      <div className="form-area">
        <div className="form-grid">
          <div>
            <label htmlFor="eventtitle">Titolo dell&apos;evento</label>
            <input id="eventtitle" className="field" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="Titolo dell'evento" />
          </div>
          <div>
            <label htmlFor="eventsearch">Partecipanti (max {MAX_EVENT_PEOPLE})</label>
            <input id="eventsearch" className="field" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Cerca personaggio…" autoComplete="off" />
            <div className="person-picker" style={{ marginTop: 7 }}>
              {term.trim() &&
                (matches.length ? (
                  matches.map((c) => (
                    <button key={c._id} type="button" className="person-choice" disabled={chosen.length >= MAX_EVENT_PEOPLE} onClick={() => setChosen((l) => [...l, c])}>
                      <Avatar small name={c.name} url={c.avatar} />
                      <span>{c.name}</span>
                    </button>
                  ))
                ) : (
                  <p className="status">Nessun altro personaggio trovato.</p>
                ))}
            </div>
            <div className="members" style={{ marginTop: 8 }}>
              {chosen.map((c) => (
                <div className="member" key={c._id}>
                  <Avatar small name={c.name} url={c.avatar} />
                  <span>{c.name}</span>
                  <button type="button" className="iconbtn" onClick={() => setChosen((l) => l.filter((x) => x._id !== c._id))} aria-label={`Rimuovi ${c.name}`}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="form-error" role="alert">
            {error}
          </div>
        </div>
      </div>
      <Composer value={draft} onChange={onDraft} onSend={create} disabled={send.isPending} onError={onError} placeholder="Racconta l'evento (forma riassuntiva, preferibilmente indiretta)…" />
    </>
  );
}
