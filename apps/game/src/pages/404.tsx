/**
 * 404 Error Page
 *
 * Pagina mostrata quando la rotta non esiste. Stessa veste della schermata
 * di errore di sessione (`AuthError`): fondo scuro, riquadro, oro, con la
 * nebbia (`public/videos/nebbia.mp4`, loop continuo, senza audio) sovrapposta.
 *
 * @module pages/404
 * @since 2.0.0
 */

import Head from 'next/head';
import Link from 'next/link';

import styles from '@/styles/pages/NotFoundPage.module.scss';

export default function Custom404(): JSX.Element {
  return (
    <>
      <Head>
        <title>Pagina non trovata | Ten Penny Novels</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div className={styles.root}>
        <video
          className={styles.fog}
          src="/videos/nebbia.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          tabIndex={-1}
        />
        <div className={styles.card}>
          <p className={styles.code} aria-hidden="true">
            404
          </p>

          <h1 className={styles.heading}>Pagina non trovata</h1>

          <p className={styles.quote}>
            «Temo che la pagina che cercate si sia dissolta nella nebbia di Londra, come un certo
            gentiluomo di dubbia reputazione…»
          </p>

          <Link href="/" className={styles.homeLink}>
            Torna al sicuro
          </Link>

          <p className={styles.footer}>Ten Penny Novels</p>
        </div>
      </div>
    </>
  );
}
