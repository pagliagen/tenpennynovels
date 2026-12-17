/**
 * Icone e costanti del popup Messaggi, copiate dal prototipo (stessi tracciati SVG).
 * Le stringhe sono costanti scritte qui, mai dati utente: per questo possono
 * andare in `dangerouslySetInnerHTML`.
 */

export type IconName =
  | 'pen' | 'group' | 'mail' | 'phone' | 'event' | 'object' | 'trash' | 'search'
  | 'back' | 'send' | 'link' | 'image' | 'filter' | 'download';

const PATHS: Record<IconName, string> = {
  pen: '<path d="M3 19l2-7L17 1l5 5L10 18l-7 3zM2 23h20v-2H2z"/>',
  group:
    '<path d="M8 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8m9 2a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7M1 21v-3a7 7 0 0 1 14 0v3H1zm16 0v-3a9 9 0 0 0-1.6-5.2A6 6 0 0 1 23 19v2z"/>',
  mail: '<path d="M1 4h22v16H1z"/><path d="m1 5 11 8L23 5" fill="none" stroke="#151713" stroke-width="2"/>',
  phone:
    '<path d="M5 2h5l1 7-4 2a13 13 0 0 0 6 6l2-4 7 1v5c0 3-3 4-6 3C8 20 2 14 1 6 1 4 2 2 5 2z"/>',
  event:
    '<path d="M3 3h3V1h2v2h8V1h2v2h3v19H3z"/><path d="M5 8h14v11H5z" fill="#151713"/><path d="m12 9 1.5 3 3.5.5-2.5 2.5.5 3.5-3-1.5-3 1.5.5-3.5L7 12.5l3.5-.5z"/>',
  object:
    '<path d="m12 1 11 6v11l-11 5L1 18V7z"/><path d="m1 7 11 6 11-6M12 13v10M7 4l11 6" fill="none" stroke="#151713" stroke-width="1.5"/>',
  trash: '<path d="M3 5h18v2H3zm3 3h12l-1 14H7zM9 2h6v2H9z"/>',
  search:
    '<path d="M10 1a9 9 0 1 0 5.7 16l5.5 6 2-2-5.6-6A9 9 0 0 0 10 1zm0 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12" fill-rule="evenodd"/>',
  back: '<path d="m9 3 2 2-6 6h18v3H5l6 6-2 2L0 12z"/>',
  send: '<path d="m1 1 23 11L1 23l4-10 12-1L5 11z"/>',
  link: '<path d="M9 3a6 6 0 0 1 9 0l3 3a6 6 0 0 1 0 9l-3 3-2-2 3-3a3 3 0 0 0 0-5l-3-3a3 3 0 0 0-5 0L8 8 6 6zm6 18a6 6 0 0 1-9 0l-3-3a6 6 0 0 1 0-9l3-3 2 2-3 3a3 3 0 0 0 0 5l3 3a3 3 0 0 0 5 0l3-3 2 2zM7 15l8-8 2 2-8 8z"/>',
  image: '<path d="M2 2h20v20H2z"/><path d="m4 18 5-7 4 5 3-4 4 6z" fill="#151713"/><circle cx="16" cy="7" r="2" fill="#151713"/>',
  filter: '<path d="M2 3h20v3l-8 9v6l-4-2v-4L2 6z"/>',
  download: '<path d="M11 2h2v12l4-4 1.6 1.6L12 18l-6.6-6.4L7 10l4 4zM3 19h18v3H3z"/>'
};

export function Icon({ name }: { name: IconName }): JSX.Element {
  return <svg aria-hidden="true" viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: PATHS[name] }} />;
}

export type Cat = 'posta' | 'telefonata' | 'evento' | 'oggetto';

export const CATS: Record<Cat, string> = {
  posta: 'Posta',
  telefonata: 'Telefonata',
  evento: 'Evento',
  oggetto: 'Consegna oggetto'
};

export const CAT_ICON: Record<Cat, IconName> = {
  posta: 'mail',
  telefonata: 'phone',
  evento: 'event',
  oggetto: 'object'
};

/** Ordine dei filtri come nel prototipo */
export const FILTER_ORDER = ['all', 'posta', 'evento', 'telefonata', 'oggetto'] as const;
export type FilterCat = (typeof FILTER_ORDER)[number];

/** Profilo senza foto */
export function Cameo(): JSX.Element {
  return (
    <svg className="cameo" viewBox="0 0 64 72" aria-hidden="true">
      <path d="M37 5C25 1 11 8 10 21c-1 4 0 7 3 10l-4 9 8 2 3 8 10 1c1 4-2 8-8 12-4 3-5 5-2 7h30c4 0 5-3 2-7-3-7-10-11-12-17 3-2 6-7 6-12 5-5 6-11 3-16C48 11 43 7 37 5Z" />
    </svg>
  );
}

export function Avatar({
  url,
  name,
  small = false,
  group = false,
  groupIcon = 'group'
}: {
  url?: string | null;
  name: string;
  small?: boolean;
  group?: boolean;
  groupIcon?: IconName;
}): JSX.Element {
  if (group) {
    return (
      <span className="avatar group" title={name}>
        {url ? <img alt={name} src={url} /> : <Icon name={groupIcon} />}
      </span>
    );
  }
  return (
    <span className={`avatar ${small ? 'small' : ''}`} title={name}>
      {url ? <img alt={name} src={url} /> : <Cameo />}
    </span>
  );
}

export function UnreadBadge({ count, extra = '' }: { count: number; extra?: string }): JSX.Element | null {
  if (!count) return null;
  return (
    <span
      className={`unread-badge ${extra}`.trim()}
      role="img"
      aria-label={`${count} ${count === 1 ? 'messaggio non letto' : 'messaggi non letti'}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
