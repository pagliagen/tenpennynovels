/**
 * Newspaper Ticker
 *
 * Fila di icone a forma di giornale sotto «THE VOICES OF LONDON»: una per notizia attiva, il testo
 * sta nel tooltip (hover, focus da tastiera, tocco; Esc chiude). Il tooltip è in portal perché la
 * sidebar ha overflow e lo taglierebbe. Nessuna notizia = nessun elemento.
 *
 * @module components/sidebar/NewspaperTicker
 */

'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useNewspaper } from '@/hooks/useNewspaper';
import styles from '@/styles/components/NewspaperTicker.module.scss';

const TOOLTIP_MAX_WIDTH = 280;
const VIEWPORT_MARGIN = 8;
const GAP = 8;

/** Icona di giornale: disegnata inline, colore da `currentColor`. */
export function NewspaperIcon({ className }: { className?: string }): JSX.Element {
  return (
    <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 5h13a1 1 0 0 1 1 1v13H6a2 2 0 0 1-2-2V5Z" />
      <path d="M18 9h2v8a2 2 0 0 1-2 2" />
      <path d="M7 9h8M7 12.5h8M7 16h5" />
    </svg>
  );
}

interface Anchor {
  id: string;
  rect: DOMRect;
}

export function NewspaperTicker(): JSX.Element | null {
  const { data: news = [] } = useNewspaper();
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const tipId = useId();

  const show = useCallback((id: string, el: HTMLElement) => setAnchor({ id, rect: el.getBoundingClientRect() }), []);
  const hide = useCallback(() => { setAnchor(null); setPinned(null); }, []);

  // Una notizia scaduta mentre il tooltip è aperto non deve lasciarlo orfano.
  const current = anchor ? news.find((n) => n._id === anchor.id) : undefined;

  useEffect(() => {
    if (!anchor) return undefined;
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') hide(); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', hide);
    };
  }, [anchor, hide]);

  // Aperto col tocco: si chiude toccando altrove.
  useEffect(() => {
    if (!pinned) return undefined;
    const onPointerDown = (event: PointerEvent): void => {
      if (!listRef.current?.contains(event.target as Node)) hide();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [pinned, hide]);

  // Posizione: centrato sopra l'icona, dentro lo schermo; se sopra non c'è posto, sotto.
  useLayoutEffect(() => {
    if (!anchor || !tipRef.current) { setPos(null); return; }
    const { width, height } = tipRef.current.getBoundingClientRect();
    const center = anchor.rect.left + anchor.rect.width / 2;
    const left = Math.min(Math.max(center - width / 2, VIEWPORT_MARGIN), window.innerWidth - width - VIEWPORT_MARGIN);
    const above = anchor.rect.top - height - GAP;
    const top = above >= VIEWPORT_MARGIN ? above : anchor.rect.bottom + GAP;
    setPos({ left, top });
  }, [anchor, current?.text]);

  if (news.length === 0) return null;

  return (
    <>
      <ul ref={listRef} className={styles.ticker} aria-label="Notizie dal giornale">
        {news.map((item) => (
          <li key={item._id}>
            <button
              type="button"
              className={styles.button}
              aria-label={`Notizia: ${item.text}`}
              aria-describedby={anchor?.id === item._id ? tipId : undefined}
              onMouseEnter={(e) => show(item._id, e.currentTarget)}
              onMouseLeave={() => { if (pinned !== item._id) setAnchor(null); }}
              onFocus={(e) => show(item._id, e.currentTarget)}
              onBlur={() => { if (pinned !== item._id) setAnchor(null); }}
              onClick={(e) => {
                // Sul tocco non c'è hover: il tocco apre, un secondo tocco chiude.
                if (pinned === item._id) hide();
                else { show(item._id, e.currentTarget); setPinned(item._id); }
              }}
            >
              <NewspaperIcon className={styles.icon} />
            </button>
          </li>
        ))}
      </ul>
      {anchor && current && typeof document !== 'undefined' && createPortal(
        <div
          ref={tipRef}
          id={tipId}
          role="tooltip"
          className={styles.tooltip}
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, maxWidth: TOOLTIP_MAX_WIDTH, visibility: pos ? 'visible' : 'hidden' }}
        >
          {current.text}
        </div>,
        document.body,
      )}
    </>
  );
}
