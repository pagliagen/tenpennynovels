/**
 * Finestra «Messaggi»: disegno proprio (`images/messages/window.webp`), come la scheda
 * personaggio ha il suo. Il CSS è quello del prototipo (MessagesWindow.module.scss).
 * Il contenuto vive in MessagesApp.
 */

'use client';

import { useWindowShell } from '@/components/windows/useWindowShell';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/messages/MessagesWindow.module.scss';
import type { WindowState } from '@/types/window-manager';

import { useState } from 'react';

import { MessagesApp, type Mode, type MobileView } from './MessagesApp';

export function MessagesWindow({ windowState }: { windowState: WindowState }): JSX.Element | null {
  const { focusWindow, minimizeWindow, closeWindow } = useWindowManagerStore();
  const { id, position, size, zIndex, isMinimized, data } = windowState;
  const { isMobile, startDrag } = useWindowShell(windowState);
  // Modo e vista mobile vivono nell'app ma il CSS li legge dal `.window` (data-mode, data-mobile-view)
  const [view, setView] = useState<{ mode: Mode; mobileView: MobileView } | null>(null);
  if (data.type !== 'messages') return null;

  const mode: Mode = view?.mode ?? data.mode ?? 'off';
  // Sotto 1280 il prototipo si centra da solo (e sotto 900 va a tutto schermo): la posizione
  // salvata vale solo sul desktop, dove la finestra si trascina.
  const style = isMobile
    ? { zIndex }
    : { zIndex, left: position.x, top: position.y, width: size.width, transform: 'none' };

  return (
    <div className={styles.root}>
      <div
        className="window"
        data-mode={mode}
        data-mobile-view={view?.mobileView ?? 'list'}
        data-design="definitiva"
        role="dialog"
        aria-labelledby="windowtitle"
        hidden={isMinimized}
        style={style}
        // mousedown e non click: vedi Window.tsx
        onMouseDown={() => focusWindow(id)}
      >
        <div className="frame">
          <header role="presentation"
            className="header"
            id="drag"
            onMouseDown={(event) => {
              if ((event.target as HTMLElement).closest('button')) return;
              startDrag(event);
            }}
          >
            <div className="brand">
              <h1 id="windowtitle">MESSAGGI</h1>
            </div>
            <div className="window-controls">
              <button type="button" onClick={() => minimizeWindow(id)} title="Riduci finestra" aria-label="Riduci finestra">
                −
              </button>
              <button type="button" onClick={() => closeWindow(id)} title="Chiudi finestra" aria-label="Chiudi finestra">
                ×
              </button>
            </div>
          </header>
          <MessagesApp
            mode={mode}
            openedAt={data.openedAt}
            prefilledRecipientId={data.prefilledRecipientId}
            prefilledRecipientName={data.prefilledRecipientName}
            autoStart={data.autoStart}
            onViewChange={setView}
          />
        </div>
      </div>
    </div>
  );
}
