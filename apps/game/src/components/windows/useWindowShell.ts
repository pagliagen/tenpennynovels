/**
 * Comportamento comune alle due cornici (popup e scheda personaggio):
 * soglia mobile e trascinamento.
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import { useWindowManagerStore } from '@/store/windowManagerStore';
import type { WindowState } from '@/types/window-manager';

export function useWindowShell({ id, position, size }: WindowState, mobileBreakpoint: number) {
  const updatePosition = useWindowManagerStore((s) => s.updatePosition);
  const [isMobile, setIsMobile] = useState(false);
  const dragOffset = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < mobileBreakpoint);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [mobileBreakpoint]);

  useEffect(() => {
    const move = (event: MouseEvent) => {
      const offset = dragOffset.current;
      if (!offset) return;
      // Resta sempre raggiungibile un lembo di finestra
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
      if (isMobile) return;
      event.preventDefault();
      dragOffset.current = { x: event.clientX - position.x, y: event.clientY - position.y };
    },
    [isMobile, position.x, position.y]
  );

  return { isMobile, startDrag };
}
