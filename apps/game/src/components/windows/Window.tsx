/**
 * Cornice comune di tutti i popup (la scheda personaggio ha SheetWindow).
 *
 * La forma è un disegno: linguetta col titolo, corpo nero e fogli sotto, con
 * «– X» già stampati su cui stanno i pulsanti. Le zone trasparenti lasciano
 * passare i click. L'area interna è propria di ogni popup: `data-popup` permette
 * a Window.module.scss di cambiarne bordo e sfondo. Su mobile niente disegno,
 * finestra a schermo intero.
 *
 * @module components/windows/Window
 * @since 2.0.0
 */

'use client';

import classNames from 'classnames';
import type { ReactNode } from 'react';

import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/windows/Window.module.scss';
import type { WindowData, WindowState } from '@/types/window-manager';

import { POPUP_MOBILE_BREAKPOINT } from './popupGeometry';
import { useWindowShell } from './useWindowShell';

/** Titoli brevi: nella linguetta ci stanno una dozzina di caratteri */
const TITLES: Record<string, string> = {
  messageOnGame: 'Messaggi IN',
  messageOffGame: 'Messaggi OFF',
  'character-directory': 'Anagrafica',
  'character-faceclaim': 'Prestavolto',
  presenti: 'Presenti',
  market: 'Mercato',
  tickets: 'Ticket'
};

/** Che popup è: il nome dell'utility, altrimenti il tipo di finestra */
function popupKey(data: WindowData): string {
  return data.type === 'utility' ? data.utilityName : data.type;
}

interface WindowProps {
  windowState: WindowState;
  children: ReactNode;
}

export function Window({ windowState, children }: WindowProps): JSX.Element {
  const { focusWindow, minimizeWindow, closeWindow } = useWindowManagerStore();
  const { id, position, size, zIndex } = windowState;
  const { isMobile, startDrag } = useWindowShell(windowState, POPUP_MOBILE_BREAKPOINT);
  const key = popupKey(windowState.data);
  const title = TITLES[key] ?? key;

  return (
    <div
      className={classNames(styles.window, isMobile && styles.mobile)}
      data-popup={key}
      role="dialog"
      aria-label={title}
      style={isMobile ? { zIndex } : { left: position.x, top: position.y, width: size.width, height: size.height, zIndex }}
      // mousedown e non click: il click risale dai figli dopo i loro handler, e una finestra
      // aperta da un pulsante interno (la busta nei Presenti) verrebbe subito scavalcata
      onMouseDown={() => focusWindow(id)}
    >
      <div className={styles.frame} onMouseDown={startDrag} />
      <div className={styles.tab} onMouseDown={startDrag}>
        <span className={styles.title}>{title}</span>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.minimizeBtn} onClick={() => minimizeWindow(id)} aria-label="Riduci" title="Riduci">
          −
        </button>
        <button type="button" className={styles.closeBtn} onClick={() => closeWindow(id)} aria-label="Chiudi" title="Chiudi">
          ×
        </button>
      </div>

      <div className={styles.panel}>{children}</div>
    </div>
  );
}
