/**
 * Finestra senza cornice della scheda personaggio: la forma è data dal disegno
 * della scheda, che porta con sé i comandi riduci/chiudi e le zone di
 * trascinamento. Le aree trasparenti lasciano passare i click.
 */
'use client';

import { useMemo, type ReactNode } from 'react';
import classNames from 'classnames';

import { SHEET_CROP, SHEET_MOBILE_BREAKPOINT } from '@/components/character/sheet/sheetGeometry';
import { SheetWindowContext } from '@/components/character/sheet/SheetWindowContext';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/character/sheet/SheetWindow.module.scss';
import type { WindowState } from '@/types/window-manager';

import { useWindowShell } from './useWindowShell';

interface SheetWindowProps {
  windowState: WindowState;
  children: ReactNode;
}

export function SheetWindow({ windowState, children }: SheetWindowProps): JSX.Element {
  const { focusWindow, minimizeWindow, closeWindow } = useWindowManagerStore();
  const { id, position, size, zIndex, isMinimized } = windowState;
  const { isMobile, startDrag } = useWindowShell(windowState, SHEET_MOBILE_BREAKPOINT);

  const controls = useMemo(
    () => ({
      scale: size.width / SHEET_CROP.width,
      isMobile,
      startDrag,
      minimize: () => minimizeWindow(id),
      close: () => closeWindow(id)
    }),
    [size.width, isMobile, startDrag, minimizeWindow, closeWindow, id]
  );

  return (
    <div
      className={classNames(styles.sheetWindow, isMobile && styles.mobile, isMinimized && styles.minimized)}
      style={isMobile ? { zIndex } : { left: position.x, top: position.y, width: size.width, height: size.height, zIndex }}
      // mousedown e non click: vedi Window.tsx
      onMouseDown={() => focusWindow(id)}
    >
      <SheetWindowContext.Provider value={controls}>{children}</SheetWindowContext.Provider>
    </div>
  );
}
