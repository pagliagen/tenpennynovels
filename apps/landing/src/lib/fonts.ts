/**
 * Font del sito (next/font). The variable classes go on <html> (see
 * _document.tsx), so `--font-base` e i `--font-heading-*` in :root si risolvono to the preloaded
 * files and no global @font-face is needed.
 */
import localFont from 'next/font/local';

export const thriftedAttire = localFont({
  src: [
    {
      path: '../../public/fonts/thrifted-attire-regular.otf',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../../public/fonts/thrifted-attire-italic.otf',
      weight: '400',
      style: 'italic',
    },
  ],
  variable: '--font-thrifted',
  display: 'swap',
  preload: true,
});

export const lesMysteres = localFont({
  src: '../../public/fonts/les-mysteres-de-paris.ttf',
  variable: '--font-mysteres',
  display: 'swap',
  preload: true,
});

export const bahnschrift = localFont({
  src: '../../public/fonts/bahnschrift.ttf',
  weight: '300 700',
  variable: '--font-bahnschrift',
  display: 'swap',
  preload: true,
});
