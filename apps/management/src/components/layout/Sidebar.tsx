/**
 * Sidebar - Hierarchical navigation sidebar
 *
 * Features:
 * - Nested categories (collapsable)
 * - Permission-based visibility
 * - Active route highlight
 */

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import classNames from 'classnames';
import { useUIStore } from '@/store/uiStore';
import { usePermissionsStore } from '@/store/permissionsStore';
import { useFeatureFlagsStore } from '@/store/featureFlagsStore';
import { usePendingCounts } from '@/hooks/api/usePendingCounts';
import styles from '@/styles/components/Sidebar.module.scss';

interface NavItem {
  key: string;
  label: string;
  icon?: string;
  href?: string;
  /** Una stringa, o più: la voce compare solo se le hai tutte (la rotta le richiede tutte). */
  permission?: string | string[];
  /** Voce nascosta se il flag corrispondente (featureFlagsStore) è false — feature legate a servizi AI non gestiti dal server */
  /** `editorialAiEnabled`: funzioni editoriali con il modello (ENABLE_IA_EDITORIAL sul server). */
  featureFlag?: 'keeperQaEnabled' | 'editorialAiEnabled';
  children?: NavItem[];
}

/**
 * `permission` = stringa dell'enum `AdminPermissions` del backend (`config/permissions/admin.ts`), la stessa
 * che richiede la rotta. Fino al 2026-12-19 12 voci usavano nomi che il backend non conosce
 * (`characters.list`, `users.list`…): per chi non è gestore il menu risultava quasi vuoto.
 * Dove una rotta non ha un permesso suo (moderazione, ticket) si usa il più vicino: vedi il commento sulla voce.
 */
const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊', href: '/' },
  {
    key: 'users',
    label: 'Utenti',
    icon: '👥',
    children: [
      { key: 'users-list', label: 'Lista Utenti', href: '/users/user-list', permission: 'users.read' },
      { key: 'users-bans', label: 'Ban List', href: '/users/ban-list', permission: 'users.ban' }
    ]
  },
  {
    key: 'characters',
    label: 'Personaggi',
    icon: '🎭',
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
    icon: '🗺️',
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
    icon: '🪶',
    children: [
      { key: 'editorial-canon-check', label: 'Revisione canone', href: '/editorial/canon-check', permission: ['documents.read', 'locations.read'] }
    ]
  },
  {
    key: 'documents',
    label: 'Documenti',
    icon: '📄',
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
    icon: '🎲',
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
    icon: '✉️',
    children: [
      { key: 'messages-ongame', label: 'Posta OnGame', href: '/messages/ongame', permission: 'messaging.moderation.manage' },
      { key: 'messages-offgame', label: 'Chat OffGame', href: '/messages/offgame', permission: 'messaging.moderation.manage' }
    ]
  },
  {
    key: 'moderation',
    label: 'Moderazione',
    icon: '🛡️',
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
    icon: '⚙️',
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
    icon: '🎫',
    children: [
      { key: 'tickets-dashboard', label: 'Panoramica ticket', href: '/tickets/dashboard', permission: 'tickets.view_stats' },
      { key: 'tickets-list', label: 'Tutti i Ticket', href: '/tickets/ticket-list', permission: 'tickets.view_stats' },
      { key: 'tickets-character-approvals', label: 'Approvazioni Personaggio', href: '/tickets/character-approvals', permission: 'tickets.view_stats' }
    ]
  }
];

/** Tre cifre bastano: oltre 99 il numero esatto non cambia la decisione. */
function formatCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}

export function Sidebar(): React.ReactElement {
  const router = useRouter();
  const { sidebarCollapsed, toggleSidebar, setSidebarCollapsed, expandedCategories, toggleCategory } = useUIStore();
  const { hasPermission, isLoading: permissionsLoading } = usePermissionsStore();
  const { keeperQaEnabled, editorialAiEnabled } = useFeatureFlagsStore();
  const pendingCounts = usePendingCounts() as Record<string, number | undefined>;

  const featureFlags = { keeperQaEnabled, editorialAiEnabled };

  const isNavItemVisible = (item: NavItem): boolean => {
    if (item.permission && ![item.permission].flat().every((p) => hasPermission(p))) return false;
    if (item.featureFlag && !featureFlags[item.featureFlag]) return false;
    return true;
  };

  const renderNavItem = (item: NavItem, level: number = 0) => {
    // Category with children
    if (item.children) {
      // Filter visible children based on permissions and feature flags
      const visibleChildren = item.children.filter(isNavItemVisible);

      // Hide category if all children are hidden
      if (visibleChildren.length === 0) {
        return null;
      }

      const hasActiveChild = visibleChildren.some(child => child.href === router.pathname);
      // La categoria della pagina corrente è sempre aperta: altrimenti si arriva da un link e non si vede dove si è.
      const isExpanded = expandedCategories.includes(item.key) || hasActiveChild;
      const categoryCount = visibleChildren.reduce((sum, child) => sum + (pendingCounts[child.key] ?? 0), 0);
      const panelId = `nav-${item.key}`;

      // Con la sidebar ridotta i figli non si vedono: il click la riapre e apre la categoria (prima non faceva nulla).
      const handleCategoryClick = () => {
        if (sidebarCollapsed) {
          setSidebarCollapsed(false);
          if (!expandedCategories.includes(item.key)) toggleCategory(item.key);
          return;
        }
        toggleCategory(item.key);
      };

      return (
        <div key={item.key} className={styles.category}>
          <button
            onClick={handleCategoryClick}
            aria-expanded={isExpanded && !sidebarCollapsed}
            aria-controls={panelId}
            className={classNames(
              styles.categoryHeader,
              hasActiveChild && styles.hasActive,
              isExpanded && styles.expanded
            )}
            title={categoryCount > 0 ? `${item.label} (${categoryCount} in attesa)` : item.label}
          >
            <span className={styles.icon} aria-hidden="true">{item.icon}</span>
            {!sidebarCollapsed && (
              <>
                <span className={styles.label}>{item.label}</span>
                {!isExpanded && categoryCount > 0 && (
                  <span className={styles.badge} aria-label={`${categoryCount} in attesa`}>{formatCount(categoryCount)}</span>
                )}
                <span className={styles.chevron} aria-hidden="true">{isExpanded ? '▼' : '▶'}</span>
              </>
            )}
            {sidebarCollapsed && categoryCount > 0 && (
              <span className={styles.badgeCollapsed} aria-label={`${categoryCount} in attesa`}>{formatCount(categoryCount)}</span>
            )}
          </button>

          {isExpanded && !sidebarCollapsed && (
            <div id={panelId} className={styles.categoryChildren}>
              {visibleChildren.map(child => renderNavItem(child, level + 1))}
            </div>
          )}
        </div>
      );
    }

    // Leaf item with href
    if (item.href) {
      // Hide if no permission or feature flag disabled
      if (!isNavItemVisible(item)) {
        return null;
      }

      const isActive = router.pathname === item.href;
      const count = pendingCounts[item.key];

      return (
        <Link
          key={item.key}
          href={item.href}
          className={classNames(
            styles.navItem,
            isActive && styles.active,
            level > 0 && styles.child
          )}
          title={item.label}
          aria-current={isActive ? 'page' : undefined}
        >
          {item.icon && <span className={styles.icon} aria-hidden="true">{item.icon}</span>}
          {!sidebarCollapsed && <span className={styles.label}>{item.label}</span>}
          {!sidebarCollapsed && count !== undefined && count > 0 && (
            <span className={styles.badge} aria-label={`${count} in attesa`}>{formatCount(count)}</span>
          )}
        </Link>
      );
    }

    return null;
  };

  return (
    <aside className={classNames(styles.sidebar, sidebarCollapsed && styles.collapsed)}>
      {/* Toggle button */}
      <button
        onClick={toggleSidebar}
        className={styles.toggleButton}
        aria-label={sidebarCollapsed ? 'Espandi sidebar' : 'Riduci sidebar'}
      >
        {sidebarCollapsed ? '→' : '←'}
      </button>

      {/* Navigation */}
      <nav className={styles.nav} aria-label="Navigazione principale">
        {permissionsLoading
          ? <p role="status" style={{ padding: '8px 16px', fontSize: 13, opacity: 0.7 }}>Carico il menu…</p>
          : NAV_ITEMS.map(item => renderNavItem(item))}
      </nav>
    </aside>
  );
}
