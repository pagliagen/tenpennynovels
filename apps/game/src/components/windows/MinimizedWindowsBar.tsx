/**
 * Minimized Windows Bar Component
 *
 * Fixed bottom bar showing minimized windows.
 * Appears within mainContent section (not full-page footer).
 *
 * @module components/windows/MinimizedWindowsBar
 * @since 2.0.0
 */

'use client';

import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/windows/MinimizedWindowsBar.module.scss';
import type { WindowState } from '@/types/window-manager';

import { popupTitle } from './windowTitles';

/** Scheda e messaggi hanno un titolo proprio, gli altri quello della linguetta */
function getWindowTitle({ data }: WindowState): string {
  if (data.type === 'characterSheet') return data.characterName || 'Scheda';
  if (data.type === 'messageOnGame' || data.type === 'messageOffGame') {
    return data.conversationTitle || popupTitle(data);
  }
  return popupTitle(data);
}

/**
 * Minimized Windows Bar Component
 *
 * Shows minimized windows in a horizontal bar at bottom of mainContent.
 *
 * @component
 * @returns {JSX.Element | null} Minimized bar or null if no minimized windows
 * @since 2.0.0
 *
 * @example
 * ```tsx
 * // In MainLayout
 * <MinimizedWindowsBar />
 * ```
 */
export function MinimizedWindowsBar(): JSX.Element | null {
  const { windows, restoreWindow, closeWindow } = useWindowManagerStore();

  // Only show minimized windows
  const minimizedWindows = windows.filter((w) => w.isMinimized);

  if (minimizedWindows.length === 0) {
    return null;
  }

  return (
    <div className={styles.minimizedBar}>
      {minimizedWindows.map((window) => {
        const title = getWindowTitle(window);

        return (
          <div key={window.id} className={styles.minimizedWindow}>
            <button
              type="button"
              className={styles.restoreBtn}
              onClick={() => restoreWindow(window.id)}
              aria-label={`Riapri ${title}`}
              title={`Riapri ${title}`}
            >
              <span className={styles.title}>{title}</span>
              <span aria-hidden="true">□</span>
            </button>

            <button
              type="button"
              className={styles.closeBtn}
              onClick={() => closeWindow(window.id)}
              aria-label={`Chiudi ${title}`}
              title="Chiudi"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
