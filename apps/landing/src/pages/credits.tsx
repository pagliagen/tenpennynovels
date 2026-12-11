import React from 'react';
import { useRouter } from 'next/router';
import { GetStaticProps } from 'next';

import { PageLayout } from '@/components/layouts/PageLayout';
import { Button } from '@/components/Button';
import { creditsBreadcrumb } from '@/utils/schemas';

export default function CreditsPage() {
  const router = useRouter();

  return (
    <PageLayout
      title="Ten Penny Novels | Crediti e Ringraziamenti"
      description="Crediti e ringraziamenti di Ten Penny Novels. Scopri il team di sviluppo e le fonti di ispirazione per il nostro gioco di ruolo vittoriano."
      canonical="https://tenpennynovels.com/credits/"
      schema={creditsBreadcrumb}
    >
      <div className="crediti-page">
        <div className="page-info-panel__close-container">
          <button
            type="button"
            className="page-info-panel__close"
            onClick={() => router.push('/')}
            aria-label="Chiudi"
          >
            ✕
          </button>
        </div>

        <h2>Crediti</h2>
        <h4>Sviluppo</h4>
        <p>
          Work in progress...
        </p>

        <div className="crediti-page__footer"> 
          <p>
            © 2026 Ten Penny Novels - Piattaforma GDR Londra Vittoriana
          </p>
        </div> 
      </div>
    </PageLayout>
  );
}

/**
 * Static Site Generation
 *
 * Credits page is fully static content (no dynamic data).
 * Pre-rendered at build time for optimal SEO and performance.
 */
export const getStaticProps: GetStaticProps = async () => {
  return {
    props: {},
    revalidate: false  // Truly static - no revalidation needed
  };
};
