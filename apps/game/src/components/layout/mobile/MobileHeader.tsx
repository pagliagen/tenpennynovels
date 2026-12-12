/**
 * Header della shell mobile: striscia sottile (niente artwork da 130px della
 * TopBar desktop) con Mappa rapida, nome della location e Posta.
 *
 * @module components/layout/mobile/MobileHeader
 */

'use client';

import styles from '@/styles/components/layout/MobileShell.module.scss';

import { MailIcon, MapIcon } from './icons';
import { useOpenOwnSheet } from './useOpenOwnSheet';

interface MobileHeaderProps {
  locationName: string;
  unreadMailCount: number;
  onQuickMap: () => void;
  onMail: () => void;
  onLocationClick: () => void;
}

export function MobileHeader({
  locationName,
  unreadMailCount,
  onQuickMap,
  onMail,
  onLocationClick,
}: MobileHeaderProps): JSX.Element {
  const ownSheet = useOpenOwnSheet();

  return (
    <header className={styles.header}>
      <button
        type="button"
        className={styles.headerAvatar}
        onClick={ownSheet.open}
        aria-label={`Scheda di ${ownSheet.name}`}
      >
        <img
          src={ownSheet.avatar || '/images/sidebar/miniavatar_default.png'}
          alt=""
          onError={(e) => {
            (e.target as HTMLImageElement).src = '/images/sidebar/miniavatar_default.png';
          }}
        />
      </button>

      <button
        type="button"
        className={styles.headerLocation}
        onClick={onLocationClick}
        aria-label={`${locationName}: informazioni sul luogo`}
      >
        <span className={styles.headerLocationName}>{locationName}</span>
        <span className={styles.headerLocationCaret} aria-hidden="true">▾</span>
      </button>

      <button type="button" className={styles.headerButton} onClick={onQuickMap} aria-label="Mappa rapida">
        <MapIcon />
      </button>

      <button type="button" className={styles.headerButton} onClick={onMail} aria-label="Posta Vittoriana">
        <MailIcon />
        {unreadMailCount > 0 && (
          <span className={styles.badge}>{unreadMailCount > 99 ? '99+' : unreadMailCount}</span>
        )}
      </button>
    </header>
  );
}
