'use client';

import { createContext, useContext, type MouseEvent } from 'react';

export interface SheetWindowControls {
  /** Scala del canvas rispetto alle misure del mockup */
  scale: number;
  isMobile: boolean;
  startDrag: (event: MouseEvent) => void;
  minimize: () => void;
  close: () => void;
}

export const SheetWindowContext = createContext<SheetWindowControls | null>(null);

export function useSheetWindow(): SheetWindowControls {
  const controls = useContext(SheetWindowContext);
  if (!controls) throw new Error('useSheetWindow va usato dentro SheetWindow');
  return controls;
}
