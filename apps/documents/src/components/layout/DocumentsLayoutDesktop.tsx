'use client';

import Link from 'next/link';
import { useRouter } from 'next/router';
import { ReactNode } from 'react';

import { useAiStatus } from '@/hooks/useAiStatus';
import { useAuthStore, selectCanReadMasterManual } from '@/store/authStore';
import styles from '@/styles/components/layout/DocumentsLayoutDesktop.module.scss';

import { SearchField } from '../search/SearchField';
import { SearchStage } from '../search/SearchStage';

import { Sidebar } from './Sidebar';

interface DocumentsLayoutDesktopProps {
  children: ReactNode;
}

interface NavTabProps {
  href: string;
  label: string;
  active: boolean;
}

/**
 * Tab della barra di navigazione.
 *
 * `<img>` e non next/image: lo sfondo è un asset decorativo a dimensione fissa
 * già in /public, e l'ottimizzazione di next/image non porta nulla qui.
 */
function NavTab({ href, label, active }: NavTabProps): JSX.Element {
  return (
    <Link href={href} className={styles.navTab}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={active ? '/images/doc_button_on.png' : '/images/doc_button_off.png'}
        alt=""
        className={styles.navTabBg}
      />
      <span className={styles.navTabLabel}>{label}</span>
    </Link>
  );
}

export function DocumentsLayoutDesktop({ children }: DocumentsLayoutDesktopProps): JSX.Element {
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const canReadMasterManual = useAuthStore(selectCanReadMasterManual);
  const { aiAvailable } = useAiStatus();

  const isActiveSection = (path: string) => router.pathname.startsWith(path);

  return (
    <div className={styles.layout}>
      <Sidebar />

      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.headerInner}>
            <nav className={styles.nav}>
              <NavTab
                href="/ambientazione"
                label="Ambientazione"
                active={isActiveSection('/ambientazione')}
              />
              <NavTab
                href="/regolamento"
                label="Regolamento"
                active={isActiveSection('/regolamento')}
              />
              {canReadMasterManual && (
                <NavTab
                  href="/manuale-master"
                  label="Manuale Master"
                  active={isActiveSection('/manuale-master')}
                />
              )}
              {isAuthenticated && (
                <NavTab
                  href="/preferiti"
                  label="Preferiti"
                  active={isActiveSection('/preferiti')}
                />
              )}
            </nav>

            <div className={styles.searchArea}>
              <SearchField
                placeholder={aiAvailable ? 'Cerca o fai una domanda...' : 'Cerca per parola chiave'}
                wrapperClassName={styles.searchInputWrapper}
                className={styles.searchInput}
                clearClassName={styles.searchClear}
              />
            </div>
          </div>
        </header>

        <main className={styles.main}>
          <div className={styles.content}>
            <SearchStage>{children}</SearchStage>
          </div>
        </main>
      </div>
    </div>
  );
}
