/**
 * Contenuto del popup «Anagrafe» (utility `character-directory`).
 *
 * Alfabeto ad arco = filtro per lettera iniziale del NOME del personaggio;
 * il campo di ricerca cerca in nome, cognome e prestavolto. I due filtri si
 * combinano e li applica il backend; le schede arrivano a pagine man mano che si scorre.
 */

'use client';

import React from 'react';

import { useCharacterDirectory, type CharacterDirectoryEntry } from '@/hooks/useCharacterDirectory';
import { useAuthStore } from '@/store/authStore';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/windows/CharacterDirectory.module.scss';

const ROWS = ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ'] as const;
const DEFAULT_AVATAR = '/images/sidebar/miniavatar_default.png';

/**
 * Geometria dell'arco, misurata sul mockup: due file con la stessa apertura
 * (±35°), raggio poco diverso e la seconda 32 px più in basso (non concentriche:
 * la seconda è più larga e sta sotto la prima).
 */
const ARC = {
  width: 292,
  height: 94,
  halfSpanDeg: 35,
  rows: [
    { radius: 224, apexY: 12 },
    { radius: 237, apexY: 44 }
  ]
} as const;

function letterPosition(row: number, index: number, count: number): React.CSSProperties {
  const { radius, apexY } = ARC.rows[row] ?? ARC.rows[0];
  const angle = ((index / (count - 1)) - 0.5) * 2 * ARC.halfSpanDeg;
  const rad = (angle * Math.PI) / 180;
  const x = ARC.width / 2 + radius * Math.sin(rad);
  const y = apexY + radius * (1 - Math.cos(rad));
  return { left: x, top: y, transform: `translate(-50%, -50%) rotate(${angle}deg)` };
}

function formatDate(iso: string | null): string {
  if (!iso) return 'mai';
  return new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function fullName(c: CharacterDirectoryEntry): string {
  return c.surname ? `${c.name} ${c.surname}` : c.name;
}

export function CharacterDirectoryContent(): JSX.Element {
  const openWindow = useWindowManagerStore((s) => s.openWindow);
  const hasGamePermission = useAuthStore((s) => s.hasGamePermission);
  const myId = useAuthStore((s) => s.selectedCharacter?._id);
  const canWriteOffGame = hasGamePermission('game:offgame-chat:create');

  const [initial, setInitial] = React.useState('');
  const [searchInput, setSearchInput] = React.useState('');
  const [search, setSearch] = React.useState('');
  React.useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useCharacterDirectory({
    initial,
    search
  });
  const characters = React.useMemo(() => data?.pages.flatMap((p) => p.characters) ?? [], [data]);

  // Pagina successiva quando la sentinella a fondo elenco entra nell'area visibile
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { root: scrollRef.current, rootMargin: '120px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, characters.length]);

  const openSheet = (c: CharacterDirectoryEntry) =>
    openWindow('characterSheet', { characterId: c._id, characterName: fullName(c), avatar: c.avatar });

  // openedAt cambia a ogni clic: la finestra è un singleton (stesso schema dei Presenti)
  const writeTo = (c: CharacterDirectoryEntry) =>
    openWindow('messages', {
      conversationId: 'messages-main',
      mode: 'off',
      conversationTitle: `Messaggio OFF-GAME a ${fullName(c)}`,
      initialView: 'new',
      prefilledRecipientId: c._id,
      prefilledRecipientName: fullName(c),
      openedAt: Date.now(),
      autoStart: true
    });

  return (
    <div className={styles.root}>
      <div className={styles.filters}>
        <div className={styles.alphabet} role="group" aria-label="Filtra per iniziale del nome">
          {ROWS.map((letters, row) =>
            [...letters].map((letter, i) => (
              <button
                key={letter}
                type="button"
                className={`${styles.letter} ${initial === letter ? styles.letterActive : ''}`}
                style={letterPosition(row, i, letters.length)}
                aria-pressed={initial === letter}
                onClick={() => setInitial((current) => (current === letter ? '' : letter))}
              >
                {letter}
              </button>
            ))
          )}
        </div>
        <input
          type="text"
          className={styles.search}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Cerca per nome pg o prestavolto"
          aria-label="Cerca per nome del personaggio o prestavolto"
        />
      </div>

      <div className={styles.divider} aria-hidden="true">
        <img src="/images/anagrafe/barra-ouija.png" alt="" className={styles.dividerImage} />
      </div>

      <div className={styles.content} ref={scrollRef}>
        {isLoading && <p className={styles.message}>Caricamento…</p>}
        {error && <p className={styles.message}>Non è stato possibile caricare l&apos;anagrafe. Riprova più tardi.</p>}
        {!isLoading && !error && characters.length === 0 && (
          <p className={styles.message}>Nessun personaggio trovato.</p>
        )}

        {characters.length > 0 && (
          <ul className={styles.grid}>
            {characters.map((c) => (
              <li key={c._id} className={styles.card}>
                <button
                  type="button"
                  className={styles.avatarButton}
                  onClick={() => openSheet(c)}
                  aria-label={`Apri la scheda di ${fullName(c)}`}
                >
                  <img
                    src={c.avatar || DEFAULT_AVATAR}
                    alt=""
                    className={styles.avatar}
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_AVATAR;
                    }}
                  />
                </button>
                <div className={styles.info}>
                  <div className={styles.nameRow}>
                    <button type="button" className={styles.name} onClick={() => openSheet(c)} title={fullName(c)}>
                      {fullName(c)}
                    </button>
                    {canWriteOffGame && c._id !== myId && (
                      <button
                        type="button"
                        className={styles.mailButton}
                        onClick={() => writeTo(c)}
                        aria-label={`Scrivi a ${fullName(c)}`}
                        title={`Scrivi a ${fullName(c)}`}
                      >
                        <svg viewBox="0 0 24 16" aria-hidden="true">
                          <rect width="24" height="16" rx="1" fill="currentColor" />
                          <path d="M1 1l11 8 11-8M1 15l8-7M23 15l-8-7" fill="none" stroke="#060606" strokeWidth="1.3" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <p className={styles.line} title={c.prestavolto}>
                    <span className={styles.label}>PV:</span> {c.prestavolto || '—'}
                  </p>
                  <p className={styles.line}>Ultimo accesso {formatDate(c.lastActive)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {hasNextPage && <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />}
        {isFetchingNextPage && <p className={styles.message}>Caricamento…</p>}
      </div>
    </div>
  );
}
