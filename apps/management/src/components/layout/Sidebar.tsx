/**
 * Sidebar - menu a «rail» (stile Magento)
 *
 * - Una colonna stretta e FISSA (sta sempre in vista, anche scorrendo una tabella lunga) con una voce per sezione:
 *   icona e nome sotto.
 * - Un clic su una sezione apre di fianco il pannello con le sue pagine; Esc, un clic fuori o la scelta di una
 *   pagina lo chiudono. Con un pannello aperto, passare il mouse su un'altra sezione lo cambia.
 * - La sezione della pagina corrente è sempre segnata: bordo a sinistra + grassetto + `aria-current`, mai solo colore.
 * - «Sistema» sta in fondo alla colonna, separato dal resto.
 * - I conteggi di lavoro in attesa sono numeri con bordo, sulla sezione e sulla singola pagina.
 *
 * Niente transizioni né animazioni (scelta dell'utente sugli stili del gestionale).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import classNames from 'classnames';
import {
  Dices,
  Drama,
  Feather,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Map as MapIcon,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon
} from 'lucide-react';
import { usePermissionsStore } from '@/store/permissionsStore';
import { usePendingCounts } from '@/hooks/api/usePendingCounts';
import styles from '@/styles/components/Sidebar.module.scss';

interface NavItem {
  key: string;
  label: string;
  href?: string;
  /** Una stringa, o più: la voce compare solo se le hai tutte (la rotta le richiede tutte). */
  permission?: string | string[];
  children?: NavItem[];
}

/**
 * `permission` = stringa dell'enum `AdminPermissions` del backend (`config/permissions/admin.ts`), la stessa
 * che richiede la rotta. Fino al 2026-12-19 12 voci usavano nomi che il backend non conosce
 * (`characters.list`, `users.list`…): per chi non è gestore il menu risultava quasi vuoto.
 * Dove una rotta non ha un permesso suo (moderazione, ticket) si usa il più vicino: vedi il commento sulla voce.
 */
const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', href: '/' },
  {
    key: 'users',
    label: 'Utenti',
    children: [
      { key: 'users-list', label: 'Lista Utenti', href: '/users/user-list', permission: 'users.read' },
      { key: 'users-bans', label: 'Ban List', href: '/users/ban-list', permission: 'users.ban' }
    ]
  },
  {
    key: 'characters',
    label: 'Personaggi',
    children: [
      { key: 'characters-list', label: 'Lista Personaggi', href: '/characters/character-list', permission: 'characters.detail.read' },
      { key: 'characters-pending', label: 'In Attesa Approvazione', href: '/characters/character-pending', permission: 'characters.detail.approve' },
      { key: 'characters-faceclaims', label: 'Prestavolti', href: '/characters/character-faceclaims', permission: 'characters.detail.approve' },
      { key: 'characters-permissions', label: 'Permessi', href: '/characters/permissions', permission: 'manager.manage_user_permissions' }
    ]
  },
  {
    key: 'locations',
    label: 'Location',
    children: [
      { key: 'locations-list', label: 'Gestione Location', href: '/locations/location-list', permission: 'locations.read' },
      { key: 'locations-danger-notices', label: 'Pericolosità e avvisi', href: '/locations/danger-notices', permission: 'locations.read' },
      { key: 'locations-curiosities', label: 'Curiosità', href: '/locations/curiosities', permission: 'locations.read' },
      { key: 'locations-position-map', label: 'Posiziona Mappa', href: '/locations/position-map', permission: 'locations.update' }
    ]
  },
  {
    key: 'editorial',
    label: 'Editoriale',
    children: [
      { key: 'editorial-canon-check', label: 'Revisione canone', href: '/editorial/canon-check', permission: ['documents.read', 'locations.read'] }
    ]
  },
  {
    key: 'documents',
    label: 'Documenti',
    children: [
      { key: 'documents-list', label: 'Lista Documenti', href: '/documents/document-list', permission: 'documents.read' },
      { key: 'documents-subtypes', label: 'Sottotipi', href: '/documents/subtypes', permission: 'documents.read' },
      { key: 'documents-seo', label: 'SEO Documenti', href: '/documents/seo-documents', permission: 'documents.read' },
      { key: 'documents-librarian', label: 'Domande Bibliotecario', href: '/documents/librarian-questions', permission: 'librarian.questions.manage' }
    ]
  },
  {
    key: 'game-data',
    label: 'Dati di Gioco',
    children: [
      { key: 'game-skills', label: 'Skills', href: '/game-data/skill-list', permission: 'skills.access' },
      { key: 'game-social-classes', label: 'Classi Sociali', href: '/game-data/social-class-list', permission: 'social_classes.access' },
      { key: 'game-occupations', label: 'Occupazioni', href: '/game-data/occupation-list', permission: 'skills.access' },
      { key: 'game-items', label: 'Mercato', href: '/game-data/item-list', permission: 'items.access' },
      { key: 'game-forum-categories', label: 'Forum - Categorie', href: '/game-data/forum-categories', permission: 'forum.manage' },
      { key: 'game-forum-topics', label: 'Forum - Argomenti', href: '/game-data/forum-topics', permission: 'forum.manage' },
      { key: 'game-newspaper', label: 'Giornale', href: '/game-data/newspaper', permission: 'newspaper.manage' }
    ]
  },
  {
    key: 'messages',
    label: 'Messaggi',
    children: [
      { key: 'messages-ongame', label: 'Posta OnGame', href: '/messages/ongame', permission: 'messaging.moderation.manage' },
      { key: 'messages-offgame', label: 'Chat OffGame', href: '/messages/offgame', permission: 'messaging.moderation.manage' }
    ]
  },
  {
    key: 'moderation',
    label: 'Moderazione',
    children: [
      { key: 'chat-scenes', label: 'Scene di gioco', href: '/moderation/chat-scenes', permission: 'chat.scenes.manage' },
      { key: 'chat-moderation', label: 'Moderazione Chat AI', href: '/moderation/chat-moderation', permission: 'chat.view_moderation' },
      { key: 'forum-moderation', label: 'Moderazione Forum AI', href: '/moderation/forum-moderation', permission: 'forum.manage' },
      { key: 'forum-discussions-moderation', label: 'Moderazione Discussioni Forum', href: '/moderation/forum-discussions', permission: 'forum.manage' },
      { key: 'forum-posts-moderation', label: 'Moderazione Post Forum', href: '/moderation/forum-posts', permission: 'forum.manage' }
    ]
  },
  {
    key: 'system',
    label: 'Sistema',
    children: [
      { key: 'system-configs', label: 'Configurazioni', href: '/system/configurations', permission: 'system.broadcast_messages' },
      { key: 'system-audit', label: 'Audit Logs', href: '/system/audit-logs', permission: 'system.view_logs' },
      { key: 'system-broadcast', label: 'Broadcast', href: '/system/broadcast', permission: 'system.broadcast_messages' },
      { key: 'system-maintenance', label: 'Manutenzione', href: '/system/maintenance', permission: 'system.maintenance_mode' },
      { key: 'system-deleted', label: 'Record Cancellati', href: '/system/deleted-records', permission: 'system.deleted_records' }
    ]
  },
  {
    key: 'tickets',
    label: 'Supporto',
    children: [
      { key: 'tickets-dashboard', label: 'Panoramica ticket', href: '/tickets/dashboard', permission: 'tickets.view_stats' },
      { key: 'tickets-list', label: 'Tutti i Ticket', href: '/tickets/ticket-list', permission: 'tickets.view_stats' },
      { key: 'tickets-character-approvals', label: 'Approvazioni Personaggio', href: '/tickets/character-approvals', permission: 'tickets.view_stats' },
      { key: 'tickets-categories', label: 'Categorie ticket', href: '/tickets/categories', permission: 'tickets.manage_categories' }
    ]
  }
];

/** Icona di ogni sezione, per `key` di `NAV_ITEMS`. */
const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  users: Users,
  characters: Drama,
  locations: MapIcon,
  editorial: Feather,
  documents: FileText,
  'game-data': Dices,
  messages: Mail,
  moderation: ShieldCheck,
  system: Settings,
  tickets: LifeBuoy
};

/** Sezioni in fondo alla colonna, separate dalle altre (come «System» in Magento): non sono lavoro di tutti i giorni. */
const FOOTER_KEYS = new Set(['system']);

/** Tre cifre bastano: oltre 99 il numero esatto non cambia la decisione. */
function formatCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}

function Badge({ count, className }: { count: number; className?: string }): React.ReactElement | null {
  if (count <= 0) return null;
  return <span className={classNames(styles.badge, className)} aria-label={`${count} in attesa`}>{formatCount(count)}</span>;
}

function RailIcon({ itemKey }: { itemKey: string }): React.ReactElement | null {
  const Icon = ICONS[itemKey];
  return Icon ? <Icon className={styles.railIcon} size={22} aria-hidden="true" strokeWidth={1.75} /> : null;
}

export function Sidebar(): React.ReactElement {
  const router = useRouter();
  const { hasPermission, isLoading: permissionsLoading } = usePermissionsStore();
  const pendingCounts = usePendingCounts() as Record<string, number | undefined>;
  // Il pannello vale solo per la pagina in cui è stato aperto: cambiando pagina si chiude senza effetti collaterali.
  const [open, setOpen] = useState<{ key: string; path: string } | null>(null);
  const openKey = open && open.path === router.pathname ? open.key : null;
  const setOpenKey = useCallback((key: string | null) => setOpen(key ? { key, path: router.pathname } : null), [router.pathname]);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const panelRef = useRef<HTMLElement | null>(null);
  /** Il focus passa al pannello solo se l'ha aperto una persona (clic o tastiera), non il passaggio del mouse. */
  const focusPanelRef = useRef(false);

  const isVisible = useCallback((item: NavItem): boolean => {
    if (item.permission && ![item.permission].flat().every((p) => hasPermission(p))) return false;
    return true;
  }, [hasPermission]);

  const close = useCallback((returnFocus: boolean) => {
    if (openKey && returnFocus) triggerRefs.current[openKey]?.focus();
    setOpenKey(null);
  }, [openKey, setOpenKey]);

  // Esc chiude e riporta il focus sulla sezione.
  useEffect(() => {
    if (!openKey) return;
    const onKeyDown = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(true); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [openKey, close]);

  // Aperto da una persona: il focus va alla prima pagina del pannello.
  useEffect(() => {
    if (openKey && focusPanelRef.current) {
      panelRef.current?.querySelector<HTMLElement>('a')?.focus();
    }
    focusPanelRef.current = false;
  }, [openKey]);

  const renderLeafLink = (item: NavItem, inPanel: boolean): React.ReactElement | null => {
    if (!item.href || !isVisible(item)) return null;
    const isActive = router.pathname === item.href;
    return (
      <Link
        key={item.key}
        href={item.href}
        className={classNames(inPanel ? styles.panelLink : styles.railItem, isActive && styles.active)}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => setOpenKey(null)}
      >
        {!inPanel && <RailIcon itemKey={item.key} />}
        <span className={inPanel ? styles.panelLabel : styles.railLabel}>{item.label}</span>
        {inPanel && <Badge count={pendingCounts[item.key] ?? 0} />}
      </Link>
    );
  };

  const renderSection = (item: NavItem): React.ReactElement | null => {
    if (!item.children) return renderLeafLink(item, false);

    const visibleChildren = item.children.filter((child) => isVisible(child));
    if (visibleChildren.length === 0) return null;

    const isOpen = openKey === item.key;
    const hasActiveChild = visibleChildren.some((child) => child.href === router.pathname);
    const total = visibleChildren.reduce((sum, child) => sum + (pendingCounts[child.key] ?? 0), 0);

    return (
      <button
        key={item.key}
        type="button"
        ref={(el) => { triggerRefs.current[item.key] = el; }}
        className={classNames(styles.railItem, hasActiveChild && styles.active, isOpen && styles.open)}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-controls={isOpen ? `nav-panel-${item.key}` : undefined}
        data-active={hasActiveChild ? 'true' : undefined}
        onClick={() => {
          if (isOpen) { setOpenKey(null); return; }
          focusPanelRef.current = true;
          setOpenKey(item.key);
        }}
        // Con un pannello già aperto, il passaggio del mouse cambia sezione senza altri clic.
        onMouseEnter={() => { if (openKey && openKey !== item.key) setOpenKey(item.key); }}
      >
        <RailIcon itemKey={item.key} />
        <span className={styles.railLabel}>{item.label}</span>
        <Badge count={total} className={styles.railBadge} />
      </button>
    );
  };

  const openSection = NAV_ITEMS.find((item) => item.key === openKey && item.children);
  const openChildren = openSection?.children?.filter((child) => isVisible(child)) ?? [];

  return (
    <>
      <aside className={styles.rail}>
        <nav className={styles.nav} aria-label="Navigazione principale">
          {permissionsLoading
            ? <p role="status" className={styles.loading}>Carico il menu…</p>
            : (
              <>
                {NAV_ITEMS.filter((item) => !FOOTER_KEYS.has(item.key)).map((item) => renderSection(item))}
                <div className={styles.railFooter}>
                  {NAV_ITEMS.filter((item) => FOOTER_KEYS.has(item.key)).map((item) => renderSection(item))}
                </div>
              </>
            )}
        </nav>
      </aside>

      {openSection && (
        <>
          {/* Un clic fuori dal pannello lo chiude. Non è un controllo: la tastiera usa Esc. */}
          <div className={styles.backdrop} aria-hidden="true" onMouseDown={() => close(false)} />
          <section
            id={`nav-panel-${openSection.key}`}
            ref={panelRef}
            className={styles.panel}
            aria-label={openSection.label}
          >
            <h2 className={styles.panelTitle}>{openSection.label}</h2>
            <div className={styles.panelLinks}>
              {openChildren.map((child) => renderLeafLink(child, true))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
