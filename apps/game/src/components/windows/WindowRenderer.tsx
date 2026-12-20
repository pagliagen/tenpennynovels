/**
 * Window Renderer Component
 *
 * Renders all open windows from WindowManagerStore.
 * Routes window content based on window.type.
 *
 * @module components/windows/WindowRenderer
 * @since 2.0.0
 */

'use client';

import { MessagesWindow } from '@/components/messages/MessagesWindow';
import { QuickMapWindow } from '@/components/quickMap/QuickMapWindow';
import { TicketsWindow } from '@/components/tickets/TicketsWindow';
import { useWindowManagerStore } from '@/store/windowManagerStore';

import { CharacterSheetContent } from './contents/CharacterSheetContent';
import { UtilityContent } from './contents/UtilityContent';
import { SheetWindow } from './SheetWindow';
import { Window } from './Window';

/**
 * Window Renderer Component
 *
 * Iterates over all open windows and renders generic Window shell
 * with type-specific content based on window.type.
 *
 * @component
 * @returns {JSX.Element | null} Rendered windows or null if no windows open
 * @since 2.0.0
 *
 * @example
 * ```tsx
 * // In MainLayout or _app.tsx
 * <WindowRenderer />
 * ```
 */
export function WindowRenderer(): JSX.Element | null {
  const { windows } = useWindowManagerStore();

  // Le finestre ridotte a icona si smontano; la scheda personaggio resta montata (nascosta)
  // per non perdere pagina aperta e testi non salvati (come Messaggi e Ticket: bozze di risposta).
  const visibleWindows = windows.filter((w) => !w.isMinimized || w.type === 'characterSheet' || w.type === 'messages' || w.type === 'tickets');

  if (visibleWindows.length === 0) {
    return null;
  }

  return (
    <>
      {visibleWindows.map((window) => window.type === 'characterSheet' && window.data.type === 'characterSheet' ? (
        <SheetWindow key={window.id} windowState={window}>
          <CharacterSheetContent characterId={window.data.characterId} />
        </SheetWindow>
      ) : window.type === 'messages' ? (
        <MessagesWindow key={window.id} windowState={window} />
      ) : window.type === 'tickets' ? (
        <TicketsWindow key={window.id} windowState={window} />
      ) : window.type === 'quickMap' ? (
        <QuickMapWindow key={window.id} windowState={window} />
      ) : (
        <Window key={window.id} windowState={window}>
          {/* Route content based on window type */}
          {window.type === 'utility' && window.data.type === 'utility' && (
            <UtilityContent utilityName={window.data.utilityName} data={window.data} />
          )}
        </Window>
      ))}
    </>
  );
}
