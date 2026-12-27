/**
 * Finestra «Ticket»: stessa cornice e stesso CSS del popup Messaggi (`images/messages/window.webp`,
 * `MessagesWindow.module.scss`). Il contenuto vive in TicketsApp.
 */

'use client';

import { useState } from 'react';

import { useWindowShell } from '@/components/windows/useWindowShell';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/messages/MessagesWindow.module.scss';
import type { WindowState } from '@/types/window-manager';

import { TicketsApp, type TicketsMobileView } from './TicketsApp';

export function TicketsWindow({ windowState }: { windowState: WindowState }): JSX.Element | null {
  const { focusWindow, minimizeWindow, closeWindow } = useWindowManagerStore();
  const { id, position, size, zIndex, isMinimized, data } = windowState;
  const { isMobile, startDrag } = useWindowShell(windowState);
  const [mobileView, setMobileView] = useState<TicketsMobileView>('list');
  if (data.type !== 'tickets') return null;

  // Sotto 1280 il CSS centra la finestra da solo: la posizione salvata vale solo sul desktop
  const style = isMobile
    ? { zIndex }
    : { zIndex, left: position.x, top: position.y, width: size.width, transform: 'none' };

  return (
    <div className={styles.root}>
      <div
        className="window"
        data-mode="off"
        data-mobile-view={mobileView}
        data-design="definitiva"
        role="dialog"
        aria-labelledby="windowtitle-tickets"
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
              <h1 id="windowtitle-tickets">TICKET</h1>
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
          <TicketsApp openedAt={data.openedAt} onViewChange={setMobileView} />
        </div>
      </div>
    </div>
  );
}
