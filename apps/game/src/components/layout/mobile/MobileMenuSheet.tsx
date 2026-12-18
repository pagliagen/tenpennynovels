/**
 * Menu della shell mobile: bottom sheet con tutto ciò che sul desktop sta in
 * TopBar (utilità, posta, ticket, opzioni) e nella sidebar (profilo, data, meteo).
 *
 * @module components/layout/mobile/MobileMenuSheet
 */

'use client';

import { useEffect, useState, type ReactNode } from 'react';

import { useEnvironment } from '@/contexts/EnvironmentContext';
import { useGamePermission } from '@/hooks/useGamePermission';
import { useNewspaper } from '@/hooks/useNewspaper';
import styles from '@/styles/components/layout/MobileShell.module.scss';

import { formatDisplayDate } from '../../sidebar/DateDisplay';
import { NewspaperIcon } from '../../sidebar/NewspaperTicker';
import { BankIcon, DocumentIcon, KeyIcon, MaskIcon, RegistryIcon, ShopIcon } from '../utilityIcons';

import {
  ChevronIcon,
  LogoutIcon,
  MailIcon,
  MapIcon,
  OffGameIcon,
  SettingsIcon,
  ShieldIcon,
  SoundIcon,
  TicketIcon,
} from './icons';
import { openExclusive } from './panels';
import { useOpenOwnSheet } from './useOpenOwnSheet';

export interface MobileMenuActions {
  onQuickMap: () => void;
  onMail: () => void;
  onOffGameChat: () => void;
  onTicket: () => void;
  onMarket: () => void;
  onCharacterDirectory: () => void;
  onCharacterFaceClaim: () => void;
  onChangePassword: () => void;
  onAudioOptions: () => void;
  onChatOptions: () => void;
  onLogout: () => void;
}

interface MobileMenuSheetProps {
  actions: MobileMenuActions;
  unreadMailCount: number;
  unreadOffGameChatCount: number;
  unreadTicketsCount: number;
  canAccessAdmin: boolean;
  onClose: () => void;
}

interface Item {
  key: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  badge?: number;
  disabled?: boolean;
  href?: string;
  onClick?: () => void;
}

export function MobileMenuSheet({
  actions,
  unreadMailCount,
  unreadOffGameChatCount,
  unreadTicketsCount,
  canAccessAdmin,
  onClose,
}: MobileMenuSheetProps): JSX.Element {
  const ownSheet = useOpenOwnSheet();
  const { environment } = useEnvironment();
  const canAccessMarket = useGamePermission('game:shops:list');
  const { documentsUrl, managementUrl } = useCrossAppUrls();
  const { data: news = [] } = useNewspaper();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  /** Chiude il menu e apre il pannello scelto, nascondendo gli altri */
  const run = (action: () => void) => () => {
    onClose();
    openExclusive(action);
  };

  const openOwnSheet = () => {
    onClose();
    ownSheet.open();
  };

  const groups: Array<{ title: string; items: Item[] }> = [
    {
      title: 'Gioco',
      items: [
        { key: 'map', label: 'Mappa rapida', icon: <MapIcon />, onClick: run(actions.onQuickMap) },
        { key: 'mail', label: 'Posta Vittoriana', icon: <MailIcon />, badge: unreadMailCount, onClick: run(actions.onMail) },
        { key: 'offgame', label: 'Chat OffGame', icon: <OffGameIcon />, badge: unreadOffGameChatCount, onClick: run(actions.onOffGameChat) },
        {
          key: 'market',
          label: 'Mercato',
          hint: canAccessMarket ? undefined : 'Richiede personaggio approvato',
          icon: <ShopIcon />,
          disabled: !canAccessMarket,
          onClick: run(actions.onMarket),
        },
        { key: 'bank', label: 'Banca', hint: 'Presto disponibile', icon: <BankIcon />, disabled: true },
      ],
    },
    {
      title: 'Personaggio e account',
      items: [
        { key: 'directory', label: 'Anagrafe', icon: <RegistryIcon />, onClick: run(actions.onCharacterDirectory) },
        { key: 'faceclaim', label: 'Il mio prestavolto', icon: <MaskIcon />, onClick: run(actions.onCharacterFaceClaim) },
        { key: 'password', label: 'Cambio password', icon: <KeyIcon />, onClick: run(actions.onChangePassword) },
        { key: 'tickets', label: 'Ticket', icon: <TicketIcon />, badge: unreadTicketsCount, onClick: run(actions.onTicket) },
        { key: 'documents', label: 'Documenti', icon: <DocumentIcon />, href: documentsUrl },
      ],
    },
    {
      title: 'Impostazioni',
      items: [
        { key: 'audio', label: 'Opzioni audio', icon: <SoundIcon />, onClick: () => { onClose(); actions.onAudioOptions(); } },
        { key: 'chat', label: 'Opzioni chat', icon: <SettingsIcon />, onClick: () => { onClose(); actions.onChatOptions(); } },
        ...(canAccessAdmin
          ? [{ key: 'admin', label: 'Pannello amministrazione', icon: <ShieldIcon />, href: managementUrl }]
          : []),
        { key: 'logout', label: 'Logout', icon: <LogoutIcon />, onClick: () => { onClose(); actions.onLogout(); } },
      ],
    },
  ];

  const characterName = ownSheet.name;
  const condition = environment?.condition || 'fog';
  const temperature = environment?.temperature ?? 5;
  const moon = environment?.moonPhase || 'waning_crescent';

  return (
    <>
      <div className={styles.sheetBackdrop} onClick={onClose} aria-hidden="true" />
      <div className={styles.sheet} role="dialog" aria-label="Menu">
        <div className={styles.sheetGrip} aria-hidden="true" />

        <button type="button" className={styles.profile} onClick={openOwnSheet} aria-label={`Scheda di ${characterName}`}>
          <img
            className={styles.profileAvatar}
            src={ownSheet.avatar || '/images/sidebar/miniavatar_default.png'}
            alt=""
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/images/sidebar/miniavatar_default.png';
            }}
          />
          <span className={styles.profileText}>
            <span className={styles.profileName}>{characterName}</span>
            <span className={styles.profileHint}>Apri la scheda</span>
          </span>
          <ChevronIcon />
        </button>

        <div className={styles.envStrip}>
          <span className={styles.envDate}>{formatDisplayDate(new Date())}</span>
          <span className={styles.envItem}>
            <img src={`/images/sidebar/weather-${condition}.png`} alt="" onError={(e) => { (e.target as HTMLImageElement).src = '/images/sidebar/weather-fog.png'; }} />
            {temperature}°C
          </span>
          <span className={styles.envItem}>
            <img src={`/images/sidebar/moon-${moon}.png`} alt="" onError={(e) => { (e.target as HTMLImageElement).src = '/images/sidebar/moon-new.png'; }} />
          </span>
        </div>

        {news.length > 0 && (
          <section className={styles.group} aria-label="Giornale">
            <h2 className={styles.groupTitle}>Giornale</h2>
            <ul className={styles.newsList}>
              {news.map((item) => (
                <li key={item._id} className={styles.newsItem}>
                  <span className={styles.itemIcon}><NewspaperIcon /></span>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {groups.map((group) => (
          <section key={group.title} className={styles.group}>
            <h2 className={styles.groupTitle}>{group.title}</h2>
            <ul className={styles.itemList}>
              {group.items.map((item) => (
                <li key={item.key}>
                  <MenuRow item={item} onNavigate={onClose} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function MenuRow({ item, onNavigate }: { item: Item; onNavigate: () => void }): JSX.Element {
  const content = (
    <>
      <span className={styles.itemIcon}>{item.icon}</span>
      <span className={styles.itemText}>
        <span className={styles.itemLabel}>{item.label}</span>
        {item.hint && <span className={styles.itemHint}>{item.hint}</span>}
      </span>
      {!!item.badge && item.badge > 0 && <span className={styles.badgeInline}>{item.badge > 99 ? '99+' : item.badge}</span>}
    </>
  );

  if (item.href !== undefined) {
    return (
      <a className={styles.item} href={item.href} target="tpn_documenti_mobile" rel="noopener noreferrer" onClick={onNavigate}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" className={styles.item} onClick={item.onClick} disabled={item.disabled}>
      {content}
    </button>
  );
}

/** Link ad altre app: il sessionId del personaggio passa in query (sessionStorage è per-scheda) */
function useCrossAppUrls(): { documentsUrl: string; managementUrl: string } {
  const [urls, setUrls] = useState({
    documentsUrl: process.env.NEXT_PUBLIC_DOCUMENTS_URL || '',
    managementUrl: process.env.NEXT_PUBLIC_MANAGEMENT_URL || '',
  });

  useEffect(() => {
    const sessionId = sessionStorage.getItem('character_session_id');
    if (!sessionId) return;
    setUrls({
      documentsUrl: `${process.env.NEXT_PUBLIC_DOCUMENTS_URL || ''}?sessionId=${sessionId}`,
      managementUrl: `${process.env.NEXT_PUBLIC_MANAGEMENT_URL || ''}?sessionId=${sessionId}`,
    });
  }, []);

  return urls;
}
