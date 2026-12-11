import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="it">
      <Head>
        {/* Favicon */}
        <link rel="icon" href="/favicon.ico" /> 
        <meta name="theme-color" content="#8B4513" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
