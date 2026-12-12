/**
 * Shell del gioco per ≤1279px (telefono e tablet): header sottile, contenuto a
 * tutta larghezza, tab bar a 4 voci (Game, Presenti, Bacheca, Menu).
 *
 * Sostituisce sidebar + TopBar + cornice desktop. Finestre, Bacheca e modali
 * restano quelli di GameLayout (montati accanto alla shell, a schermo intero).
 * Niente soglie interne: la shell è fluida da 320 a 1279px.
 *
 * @module components/layout/mobile/MobileShell
 */

'use client';

import { useCallback, useState, type ReactNode } from 'react';

import { usePresence } from '@/hooks/usePresence';
import styles from '@/styles/components/layout/MobileShell.module.scss';

import { MobileHeader } from './MobileHeader';
import { MobileMenuSheet, type MobileMenuActions } from './MobileMenuSheet';
import { MobileTabBar } from './MobileTabBar';
import { openExclusive, usePanelExclusion } from './panels';
import { useMobileViewport } from './useMobileViewport';

interface MobileShellProps {
  children: ReactNode;
  locationName: string;
  unreadMailCount: number;
  unreadForumCount: number;
  unreadOffGameChatCount: number;
  unreadTicketsCount: number;
  canAccessAdmin: boolean;
  actions: MobileMenuActions;
  onLocationClick: () => void;
}

export function MobileShell({
  children,
  locationName,
  unreadMailCount,
  unreadForumCount,
  unreadOffGameChatCount,
  unreadTicketsCount,
  canAccessAdmin,
  actions,
  onLocationClick,
}: MobileShellProps): JSX.Element {
  // Carica e tiene aggiornata la lista dei presenti: sul desktop lo fa la sidebar
  // (LocationPresenceList), qui non c'è e la finestra Presenti resterebbe vuota
  usePresence();
  const { keyboardOpen } = useMobileViewport();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setIsMenuOpen(false), []);

  usePanelExclusion(closeMenu);

  return (
    <div className={styles.shell} data-keyboard={keyboardOpen || undefined}>
      <MobileHeader
        locationName={locationName}
        unreadMailCount={unreadMailCount}
        onQuickMap={() => openExclusive(actions.onQuickMap)}
        onMail={() => openExclusive(actions.onMail)}
        onLocationClick={onLocationClick}
      />

      <main className={styles.body}>{children}</main>

      {!keyboardOpen && (
        <MobileTabBar
          unreadForumCount={unreadForumCount}
          isMenuOpen={isMenuOpen}
          onToggleMenu={() => setIsMenuOpen((open) => !open)}
          onCloseMenu={closeMenu}
        />
      )}

      {isMenuOpen && (
        <MobileMenuSheet
          actions={actions}
          unreadMailCount={unreadMailCount}
          unreadOffGameChatCount={unreadOffGameChatCount}
          unreadTicketsCount={unreadTicketsCount}
          canAccessAdmin={canAccessAdmin}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
