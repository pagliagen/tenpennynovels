import localFont from 'next/font/local';

/**
 * Font del sito (next/font). Le classi `variable` vanno su <html> (vedi _document.tsx):
 * le variabili --font-* in globals.scss si risolvono quindi anche nei portali.
 * Unico punto in cui si caricano i font.
 */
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
  variable: '--font-bahnschrift',
  display: 'swap',
  preload: true,
});

// Macchina da scrivere del «foglietto» (layout Quote). Apache 2.0, licenza in public/fonts.
export const specialElite = localFont({
  src: '../../public/fonts/special-elite.ttf',
  variable: '--font-special-elite',
  display: 'swap',
  preload: false,
});
