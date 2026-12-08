/** Icone del menu Utilità: prendono il colore del testo */

import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const ShopIcon = () => (
  <Icon>
    <path d="M3 2h18v4H3zM2 7h20v4.5h-2V22H4V11.5H2zm4 5v5h5v-5zm7 0v10h5V12z" fillRule="evenodd" />
  </Icon>
);

export const BankIcon = () => (
  <Icon>
    <path d="M12 1 2 6.5V9h20V6.5zM4 11h3v7H4zm6.500 0h3v7h-3zM17 11h3v7h-3zM2 20h20v3H2z" />
  </Icon>
);

export const RegistryIcon = () => (
  <Icon>
    <path d="M5 2h15v20H5a2 2 0 0 1-2-2v-1h2v-2H3v-2h2v-2H3v-2h2V9H3V7h2V5H3V4a2 2 0 0 1 2-2zm4 4v6h7V6zm1.500 1.500h4V9h-4z" fillRule="evenodd" />
  </Icon>
);

export const MaskIcon = () => (
  <Icon>
    <path d="M3 3c6 2 12 2 18 0v9c0 5.5-4.500 9-9 10-4.500-1-9-4.500-9-10zm3 6c1 2 4 2 5 0-1.500-1.500-3.500-1.500-5 0zm7 0c1 2 4 2 5 0-1.500-1.500-3.500-1.500-5 0zm-5 6c1.500 3 6.500 3 8 0z" fillRule="evenodd" />
  </Icon>
);

export const KeyIcon = () => (
  <Icon>
    <path d="M8 6a6 6 0 0 1 5.700 4H23v4h-2v4h-4v-4h-3.300A6 6 0 1 1 8 6zm0 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" fillRule="evenodd" />
  </Icon>
);

export const DocumentIcon = () => (
  <Icon>
    <path d="M5 2h10l5 5v15H5zm3 9v2h9v-2zm0 4v2h9v-2z" fillRule="evenodd" />
  </Icon>
);
