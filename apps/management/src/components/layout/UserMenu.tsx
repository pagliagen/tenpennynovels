/**
 * UserMenu - nome dell'utente nell'header con il menu di uscita.
 */

import React, { useEffect, useRef, useState } from 'react';
import { logoutEverywhere } from '@/lib/auth/logout';
import styles from '@/styles/components/UserMenu.module.scss';

export interface UserMenuProps {
  name: string;
}

export function UserMenu({ name }: UserMenuProps): React.ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logoutEverywhere();
  };

  return (
    <div className={styles.container} ref={containerRef}>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <span className={styles.name}>{name}</span>
        <span className={styles.chevron} aria-hidden="true">{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <div className={styles.menu}>
          <p className={styles.note}>
            L&apos;uscita vale per tutti i siti di Ten Penny Novels: anche il gioco, se è aperto in un&apos;altra scheda.
          </p>
          <button
            type="button"
            className={styles.logoutButton}
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? 'Uscita in corso…' : 'Esci da tutti i siti'}
          </button>
        </div>
      )}
    </div>
  );
}
