'use client';

import { useRouter } from 'next/router';
import { useEffect, useLayoutEffect, useRef } from 'react';

import { useOptionalSearchContext } from '@/contexts/SearchContext';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { sanitizeDocumentHtml } from '@/lib/sanitizeDocumentHtml';
import { highlightElement } from '@/lib/search/highlight';
import styles from '@/styles/components/documents/DocumentDetail.module.scss';
import type { DocumentDetail as DocumentDetailType } from '@/types/document'; 

import { TableOfContents, tocSections } from './TableOfContents';


// useLayoutEffect avvisa nel render lato server (Pages Router, React 18).
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface DocumentDetailProps {
  data: DocumentDetailType;
}

export function DocumentDetail({ data }: DocumentDetailProps): JSX.Element {
  const { document, sections, childDocuments } = data;
  const isDesktop = useIsDesktop(1024);
  // Lo spazio dell'indice sulla griglia resta riservato anche quando non c'è
  // abbastanza materiale per mostrarlo: altrimenti il contenuto si allarga a
  // piena larghezza e la larghezza dell'articolo cambia documento per
  // documento in modo inconsistente.
  const showTOC = isDesktop && sections && tocSections(sections).length >= 2;
  const articleRef = useRef<HTMLElement>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const { asPath } = useRouter();
  const search = useOptionalSearchContext();
  const terms = search?.highlightTerms ?? '';
  const jump = search?.jump ?? 0;

  // Prima l'evidenziazione, poi lo scorrimento, che può puntare a un <mark>.
  useEffect(() => {
    const content = contentRef.current;
    if (!content || !terms) return;
    return highlightElement(content, terms.split(' '));
  }, [document._id, document.content, terms]);

  // Cambiando documento si riparte dall'alto PRIMA degli effect dell'indice
  // (quelli dei figli girano prima di quelli del padre e leggerebbero lo
  // scrollTop della pagina precedente). Solo al cambio di documento: un
  // cambio di hash sulla stessa pagina non deve far saltare in cima.
  useIsomorphicLayoutEffect(() => {
    const article = articleRef.current;
    if (article) article.scrollTop = 0;
  }, [document._id]);

  useEffect(() => {
    const hash = window.location.hash;

    if (!hash) {
      articleRef.current?.scrollTo(0, 0);
      return;
    }

    const timeoutId = setTimeout(() => {
      const article = articleRef.current;
      if (!article) return;
      const anchor = window.document.getElementById(decodeURIComponent(hash.substring(1)));
      // Se in una sezione lunga la parola cercata resta fuori vista, si va alla
      // parola, senza mai uscire dalla sezione: un risultato solo semantico può
      // non contenerla affatto.
      const follows = (from: Node, node: Node) => !!(from.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
      const nextHeading = Array.from(contentRef.current?.querySelectorAll('h1[id], h2[id], h3[id]') ?? []).find(
        (heading) => !!anchor && follows(anchor, heading)
      );
      const mark = Array.from(contentRef.current?.querySelectorAll<HTMLElement>('mark[data-search-mark]') ?? []).find(
        (m) => (!anchor || follows(anchor, m)) && (!nextHeading || follows(m, nextHeading))
      );
      const anchorTop = anchor?.offsetTop ?? 0;
      const markIsFar = !!mark && mark.offsetTop - anchorTop > article.clientHeight * 0.7;
      const top = markIsFar ? mark.offsetTop - article.clientHeight / 3 : anchorTop - 10;
      if (anchor || mark) article.scrollTo({ top, behavior: 'smooth' });
    }, 100);
    return () => clearTimeout(timeoutId);
  }, [document.content, asPath, jump]);

  return ( 
      <article ref={articleRef} className={styles.article}>

        <div className={isDesktop ? styles.bodyLayout : styles.bodyLayoutFullWidth}>
          <div className={styles.body}>
            <div
              ref={contentRef}
              className={styles.documentContent}
              dangerouslySetInnerHTML={{
                __html: sanitizeDocumentHtml(document.content || '')
              }}
            />
 
            {!document.content && (!childDocuments || childDocuments.length === 0) && (
              <div className={styles.emptyState}>
                <p>Questo documento non contiene ancora contenuto.</p>
              </div>
            )}
          </div>

          {showTOC && (
            <aside className={styles.tocAside}>
              <TableOfContents mode="anchors" sections={sections} scrollContainerRef={articleRef} />
            </aside>
          )}
        </div>
      </article>
  );
}
