'use client';

import Link from 'next/link';
import { useRouter } from 'next/router';
import { ReactNode } from 'react';

import { useSearchContext } from '@/contexts/SearchContext';
import { useAuthStore, selectCanReadMasterManual } from '@/store/authStore';
import styles from '@/styles/components/layout/DocumentsLayoutMobile.module.scss';

import { SearchField } from '../search/SearchField';
import { SearchStage } from '../search/SearchStage';

import { HamburgerMenu } from './HamburgerMenu';


interface DocumentsLayoutMobileProps {
  children: ReactNode;
}

export function DocumentsLayoutMobile({ children }: DocumentsLayoutMobileProps): JSX.Element {
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const canReadMasterManual = useAuthStore(selectCanReadMasterManual);
  const { isOpen: searchOpen, open: openSearch, close: closeSearch } = useSearchContext();

  const isActiveSection = (path: string) => router.pathname.startsWith(path);

  return (
    <div className={styles.layout}>
      {/* Intestazione: menu, logo, ricerca */}
      <header className={styles.header}>
        <HamburgerMenu />

        <Link href="/" className={styles.logo}>
          <img
            src="/images/title.png"
            alt="Ten Penny Novels"
            width={120}
            height={50}
            className={styles.logoImage}
          />
        </Link>

        <div className={styles.searchArea}>
          <button
            type="button"
            className={styles.searchToggle}
            onClick={searchOpen ? closeSearch : openSearch}
            aria-label={searchOpen ? 'Chiudi la ricerca' : 'Ricerca'}
          >
            {searchOpen ? '✕' : '🔍'}
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className={styles.searchRow}>
          <SearchField
            placeholder="Ricerca..."
            wrapperClassName={styles.searchInputWrapper}
            className={styles.searchInput}
            clearClassName={styles.searchClear}
            autoFocus
          />
        </div>
      )}

      {/* Menu Bar: Ambientazione | Regolamento | Manuale Master | Preferiti */}
      <nav className={styles.menuBar}>
        <Link
          href="/ambientazione"
          className={`${styles.menuTab} ${isActiveSection('/ambientazione') ? styles.active : ''}`}
        >
          Ambientazione
        </Link>
        <Link
          href="/regolamento"
          className={`${styles.menuTab} ${isActiveSection('/regolamento') ? styles.active : ''}`}
        >
          Regolamento
        </Link>
        {canReadMasterManual && (
          <Link
            href="/manuale-master"
            className={`${styles.menuTab} ${isActiveSection('/manuale-master') ? styles.active : ''}`}
          >
            Manuale Master
          </Link>
        )}
        {isAuthenticated && (
          <Link
            href="/preferiti"
            className={`${styles.menuTab} ${isActiveSection('/preferiti') ? styles.active : ''}`}
          >
            Preferiti
          </Link>
        )}
      </nav>

      {/* Content */}
      <main className={styles.main}>
        <div className={styles.content}>
          <SearchStage>{children}</SearchStage>
        </div>
      </main>
    </div>
  );
}
