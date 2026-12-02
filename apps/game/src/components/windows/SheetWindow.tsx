/**
 * Finestra senza cornice della scheda personaggio: la forma è data dal disegno
 * della scheda, che porta con sé i comandi riduci/chiudi e le zone di
 * trascinamento. Le aree trasparenti lasciano passare i click.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import classNames from 'classnames';

import { SHEET_CROP, SHEET_MOBILE_BREAKPOINT } from '@/components/character/sheet/sheetGeometry';
import { SheetWindowContext } from '@/components/character/sheet/SheetWindowContext';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/character/sheet/SheetWindow.module.scss';
import type { WindowState } from '@/types/window-manager';

interface SheetWindowProps {
  windowState: WindowState;
  children: ReactNode;
}

export function SheetWindow({ windowState, children }: SheetWindowProps): JSX.Element {
  const { updatePosition, focusWindow, minimizeWindow, closeWindow } = useWindowManagerStore();
  const { id, position, size, zIndex, isMinimized } = windowState;
  const [isMobile, setIsMobile] = useState(false);
  const dragOffset = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < SHEET_MOBILE_BREAKPOINT);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    const move = (event: MouseEvent) => {
      const offset = dragOffset.current;
      if (!offset) return;
      // Resta sempre raggiungibile un lembo di scheda
      updatePosition(id, {
        x: Math.max(120 - size.width, Math.min(event.clientX - offset.x, window.innerWidth - 120)),
        y: Math.max(0, Math.min(event.clientY - offset.y, window.innerHeight - 100))
      });
    };
    const stop = () => {
      dragOffset.current = null;
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', stop);
    return () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', stop);
    };
  }, [id, size.width, updatePosition]);

  const startDrag = useCallback(
    (event: ReactMouseEvent) => {
      event.preventDefault();
      dragOffset.current = { x: event.clientX - position.x, y: event.clientY - position.y };
    },
    [position.x, position.y]
  );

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
