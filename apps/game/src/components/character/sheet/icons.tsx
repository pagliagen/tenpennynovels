/** Icone vettoriali del mockup */

export function PencilIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 16.8 15.6 4.2 19.8 8.4 7.2 21H3ZM17 2.8 18.5 1.3Q19.3.5 20.1 1.3L22.7 3.9Q23.5 4.7 22.7 5.5L21.2 7Z" />
    </svg>
  );
}

export function FeatherIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <path d="M12 18C10 10 21 2 30 1C28 11 22 18 15 19L10 25 8 24 22 9 13 20Z" />
      <path d="M6 18H13V21L16 24V29H2V24L6 21Z" />
      <path d="M5 25H13V27H5Z" fill="#090909" />
    </svg>
  );
}

export function PlayIcon({ playing }: { playing: boolean }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={playing ? 'M7 5H10V19H7ZM14 5H17V19H14Z' : 'M8 5L19 12 8 19Z'} />
    </svg>
  );
}

export function UploadIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 3V16M7 8L12 3 17 8M4 15V21H20V15" />
    </svg>
  );
}
