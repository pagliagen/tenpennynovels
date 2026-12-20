/**
 * Custom Document Component
 *
 * Customizes HTML document structure with Victorian fonts and metadata.
 *
 * @module pages/_document
 * @since 1.0.0
 */

import { Html, Head, Main, NextScript } from 'next/document';

import { thriftedAttire, lesMysteres, bahnschrift, specialElite } from '@/lib/fonts';

export default function Document() {
  return (
    <Html
      lang="it"
      data-scroll-behavior="smooth"
      className={`${bahnschrift.variable} ${thriftedAttire.variable} ${lesMysteres.variable} ${specialElite.variable}`}
    >
      <Head>
        {/* Favicon */}
        <link rel="icon" href="/favicon.ico" /> 
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
