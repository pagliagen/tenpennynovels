/**
 * Tab bar della shell mobile (≤1279px): Pagina corrente (Chat/Luoghi) | Presenti | Bacheca | Menu.
 *
 * Presenti e Bacheca non sono pannelli nuovi: sono la finestra Presenti del window
 * manager e il ForumModal, riusati sopra la vista Game (che resta sempre montata,
 * senza perdere scroll o bozze). Lo stato attivo si deriva dagli store; l'esclusione
 * fra pannelli sta in `panels.ts`.
 *
 * @module components/layout/mobile/MobileTabBar
 */

'use client';

import classNames from 'classnames';
import { useRouter } from 'next/router';

import { usePresenceWindow } from '@/hooks/usePresenceWindow';
import { useForumStore } from '@/store/forumStore';
import { useWindowManagerStore } from '@/store/windowManagerStore';
import styles from '@/styles/components/layout/MobileShell.module.scss';

import { ChatIcon, MenuIcon, PeopleIcon, ScrollIcon } from './icons';
import { hideAllWindows, openExclusive } from './panels';

interface MobileTabBarProps {
  unreadForumCount?: number;
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
}

export function MobileTabBar({
  unreadForumCount = 0,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
}: MobileTabBarProps): JSX.Element {
  const isForumActive = useForumStore((s) => s.isOpen && !s.isCollapsed);
  const openForum = useForumStore((s) => s.openForum);
  const collapseForum = useForumStore((s) => s.collapseForum);
  const { isOpen: isPresenceActive, open: openPresence, close: closePresence } = usePresenceWindow();
  const hasVisibleWindow = useWindowManagerStore((s) => s.windows.some((w) => !w.isMinimized));

  // «Game» era un nome vago: il pulsante riporta alla pagina sotto i pannelli,
  // quindi prende il nome di quella pagina
  const { pathname } = useRouter();
  const mainLabel = pathname.endsWith('/chat') ? 'Chat' : pathname.startsWith('/locations') ? 'Luoghi' : 'Home';

  const isGameActive = !isMenuOpen && !isForumActive && !hasVisibleWindow;

  const handleGame = () => {
    onCloseMenu();
    hideAllWindows();
    if (isForumActive) collapseForum();
  };

  const handlePresence = () => {
    onCloseMenu();
    if (isPresenceActive) closePresence();
    else openExclusive(openPresence);
  };

  const handleForum = () => {
    onCloseMenu();
    if (isForumActive) collapseForum();
    else openExclusive(openForum);
  };

  return (
    <nav className={styles.tabBar} aria-label="Navigazione principale">
      <TabButton
        label={mainLabel}
        active={isGameActive}
        onClick={handleGame}
        icon={<ChatIcon />}
      />
      <TabButton
        label="Presenti"
        active={isPresenceActive && !isMenuOpen}
        onClick={handlePresence}
        icon={<PeopleIcon />}
      />
      <TabButton
        label="Bacheca"
        active={isForumActive && !isMenuOpen}
        onClick={handleForum}
        icon={<ScrollIcon />}
        badge={unreadForumCount}
      />
      <TabButton
        label="Menu"
        active={isMenuOpen}
        onClick={onToggleMenu}
        icon={<MenuIcon />}
        expanded={isMenuOpen}
      />
    </nav>
  );
}

interface TabButtonProps {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: JSX.Element;
  badge?: number;
  expanded?: boolean;
}

function TabButton({ label, active, onClick, icon, badge = 0, expanded }: TabButtonProps): JSX.Element {
  return (
    <button
      type="button"
      className={classNames(styles.tab, active && styles.tabActive)}
      onClick={onClick}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      aria-current={active ? 'page' : undefined}
    >
      <span className={styles.tabIcon}>
        {icon}
        {badge > 0 && <span className={styles.badge}>{badge > 99 ? '99+' : badge}</span>}
      </span>
      <span className={styles.tabLabel}>{label}</span>
    </button>
  );
}
