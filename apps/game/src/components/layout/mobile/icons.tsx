/**
 * Icone della shell mobile: tratto semplice, colore ereditato (`currentColor`).
 */

import type { SVGProps } from 'react';

function Svg(props: SVGProps<SVGSVGElement>): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  );
}

export const ChatIcon = (): JSX.Element => (
  <Svg>
    <path d="M4 5h16v11H9l-5 4z" />
    <path d="M8 9.5h8M8 12.5h5" />
  </Svg>
);

export const PeopleIcon = (): JSX.Element => (
  <Svg>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19c0-3.2 2.7-5.2 6-5.2s6 2 6 5.2" />
    <path d="M16 5.2a3 3 0 0 1 0 5.6M18.5 14.2c1.6.7 2.5 2.1 2.5 4.8" />
  </Svg>
);

export const ScrollIcon = (): JSX.Element => (
  <Svg>
    <path d="M7 4h11a2 2 0 0 1 2 2v1H9" />
    <path d="M7 4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7" />
    <path d="M9 11h7M9 14h5" />
  </Svg>
);

export const MenuIcon = (): JSX.Element => (
  <Svg>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
);

export const MailIcon = (): JSX.Element => (
  <Svg>
    <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" />
    <path d="m4 7 8 6 8-6" />
  </Svg>
);

export const MapIcon = (): JSX.Element => (
  <Svg>
    <path d="m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z" />
    <path d="M9 4.5v13M15 6.5v13" />
  </Svg>
);

export const TicketIcon = (): JSX.Element => (
  <Svg>
    <path d="M4 8a2 2 0 0 0 0 4v0a2 2 0 0 0 0 4v1.5h16V16a2 2 0 0 0 0-4v0a2 2 0 0 0 0-4V6.5H4z" />
    <path d="M14 7v10" strokeDasharray="2 2" />
  </Svg>
);

export const OffGameIcon = (): JSX.Element => (
  <Svg>
    <path d="M12 4C7.6 4 4 7 4 10.8c0 2 1 3.8 2.6 5L6 20l4-2.1c.6.1 1.3.2 2 .2 4.4 0 8-3 8-6.8S16.4 4 12 4z" />
  </Svg>
);

export const SoundIcon = (): JSX.Element => (
  <Svg>
    <path d="M4 10v4h3.5L12 18V6L7.5 10z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Svg>
);

export const SettingsIcon = (): JSX.Element => (
  <Svg>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
  </Svg>
);

export const ShieldIcon = (): JSX.Element => (
  <Svg>
    <path d="M12 3.5 5 6v5.5c0 4.2 2.8 7.4 7 9 4.2-1.6 7-4.8 7-9V6z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </Svg>
);

export const LogoutIcon = (): JSX.Element => (
  <Svg>
    <path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10" />
    <path d="M15 8l4 4-4 4M19 12H9" />
  </Svg>
);

export const ChevronIcon = (): JSX.Element => (
  <Svg width="16" height="16">
    <path d="m9 6 6 6-6 6" />
  </Svg>
);
