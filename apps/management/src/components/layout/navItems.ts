/**
 * Voci del menu di gestione. Sono dati puri (niente React) così si possono testare: l'interfaccia sta in `Sidebar.tsx`.
 * Le icone non stanno qui ma in `Sidebar.tsx`, per `key`.
 */

export interface NavItem {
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
export const NAV_ITEMS: NavItem[] = [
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
      { key: 'tickets-character-approvals', label: 'Approvazioni Personaggio', href: '/tickets/character-approvals', permission: 'tickets.view_stats' }
    ]
  }
];
