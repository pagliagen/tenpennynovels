/**
 * Mappa rapida come finestra del window manager (desktop): si trascina dalla barra in alto e si chiude,
 * ma non si riduce a icona. Il disegno e il contenuto restano quelli di `QuickMap`.
 * Sotto 1280px il gioco usa ancora la versione modale (schermo intero, non spostabile).
 */

'use client';

import { QUICK_MAP_DRAG_BAR, QUICK_MAP_SHEET } from '@/components/windows/popupGeometry';
import { useWindowShell } from '@/components/windows/useWindowShell';
import { useLocationStore } from '@/store/locationStore';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/quickMap/quickMap.module.scss';
import type { WindowState } from '@/types/window-manager';

import { QuickMap } from './QuickMap';

export function QuickMapWindow({ windowState }: { windowState: WindowState }): JSX.Element | null {
  const focusWindow = useWindowManagerStore((s) => s.focusWindow);
  const closeWindow = useWindowManagerStore((s) => s.closeWindow);
  const locations = useLocationStore((s) => s.locations);
  const { id, position, size, zIndex, data } = windowState;
  const { startDrag } = useWindowShell(windowState);
  if (data.type !== 'quickMap') return null;

  // La finestra è nata già della misura giusta: la scala del foglio si ricava dalla sua altezza.
  const scale = (size.height - QUICK_MAP_DRAG_BAR) / QUICK_MAP_SHEET.height;

  return (
    <div
      className={styles.windowRoot}
      role="dialog"
      aria-label="Mappa rapida"
      style={{ left: position.x, top: position.y, width: size.width, height: size.height, zIndex }}
      // mousedown e non click: vedi Window.tsx
      onMouseDown={() => focusWindow(id)}
    >
      <div role="presentation"
        className={styles.dragBar}
        style={{ width: Math.round(QUICK_MAP_SHEET.width * scale) }}
        onMouseDown={(event) => {
          if ((event.target as HTMLElement).closest('button')) return;
          startDrag(event);
        }}
      >
        <button type="button" className={styles.dragClose} onClick={() => closeWindow(id)} aria-label="Chiudi mappa" title="Chiudi">
          ×
        </button>
      </div>
      <QuickMap
        locations={locations}
        currentLocationId={data.currentLocationId}
        windowScale={scale}
        onClose={() => closeWindow(id)}
      />
    </div>
  );
}
