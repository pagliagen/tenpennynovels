/**
 * TableOfContents Component
 *
 * Sticky table of contents with two modes:
 * - 'routes': Links to child document pages (parent view)
 * - 'anchors': Anchor links within same page (child view)
 *
 * @module components/documents/TableOfContents
 * @since 1.0.0
 */

'use client';

import Link from 'next/link';
import React, { useState, useEffect, useRef } from 'react';

import styles from '@/styles/components/documents/TableOfContents.module.scss';
import type { DocumentSection, HierarchicalChild } from '@/types/document';

interface TableOfContentsProps {
  mode: 'routes' | 'anchors' | 'hierarchical';
  items?: Array<{  // For 'routes' mode
    _id: string;
    slug: string;
    title: string;
    depth: number;
    order: number;
  }>;
  sections?: DocumentSection[];  // For 'anchors' mode
  childDocuments?: HierarchicalChild[];  // For 'hierarchical' mode
  currentPath?: string;  // Current document path
  baseUrl?: string;  // For constructing route URLs
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
}

const SCROLL_OFFSET = 30;

/**
 * Voci dell'indice in modalità 'anchors': titoli dei documenti figli e
 * sezioni H2. Gli H3 restano nella pagina (con il loro id) ma non nell'indice;
 * la sezione attiva resta quella dell'H2 che li contiene. Senza `headingLevel`
 * (risposta di un backend precedente) la sezione si mostra come prima.
 */
export function tocSections(sections: DocumentSection[]): DocumentSection[] {
  return sections.filter(
    (s) => !s.isRootChunk && (s.isDocumentTitle || s.headingLevel === undefined || s.headingLevel <= 2)
  );
}

export function TableOfContents({ mode, items, sections, childDocuments, currentPath, baseUrl, scrollContainerRef }: TableOfContentsProps): JSX.Element {
  const [activeSection, setActiveSection] = useState<string | null>(null);
  // Dopo un clic sull'indice la voce scelta resta attiva finché l'utente non
  // riprende a scorrere: a fine pagina più titoli sono già in vista e la soglia
  // da sola sceglierebbe l'ultimo, non quello cliccato.
  const clickLockRef = useRef(false);

  useEffect(() => {
    if (mode !== 'anchors' || !sections) return;
    const entries = tocSections(sections);

    const container = scrollContainerRef?.current;
    if (!container) return;

    // Nuove sezioni = altra pagina: niente voce né blocco della precedente.
    clickLockRef.current = false;
    setActiveSection(null);

    const handleScroll = () => {
      if (clickLockRef.current) return;
      // Soglia mobile: in cima è l'offset fisso, in fondo copre tutta la
      // viewport. Senza, una sezione finale più corta dello schermo non
      // potrebbe mai portare il proprio titolo fino alla soglia e la sua
      // voce non si evidenzierebbe mai (idem per più sezioni corte in coda).
      const maxScroll = container.scrollHeight - container.clientHeight;
      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, container.scrollTop / maxScroll)) : 0;
      const scrollTop = container.scrollTop + SCROLL_OFFSET + progress * container.clientHeight;

      for (let i = entries.length - 1; i >= 0; i--) {
        const section = entries[i];
        if (!section) continue;

        const element = document.getElementById(section.slug);

        if (element && element.offsetTop <= scrollTop) {
          setActiveSection(section.slug);
          break;
        }
      }
    };

    const releaseLock = () => {
      clickLockRef.current = false;
    };
    const userEvents = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

    container.addEventListener('scroll', handleScroll);
    userEvents.forEach((ev) => container.addEventListener(ev, releaseLock, { passive: true }));
    handleScroll();

    return () => {
      container.removeEventListener('scroll', handleScroll);
      userEvents.forEach((ev) => container.removeEventListener(ev, releaseLock));
    };
  }, [mode, sections, scrollContainerRef]);

  const scrollToSection = (slug: string) => {
    const element = document.getElementById(slug);
    const container = scrollContainerRef?.current;
    if (element && container) {
      clickLockRef.current = true;
      setActiveSection(slug);
      container.scrollTo({ top: element.offsetTop - SCROLL_OFFSET, behavior: 'smooth' });
      window.history.pushState(null, '', `#${slug}`);
    }
  };

  // Routes mode: TOC with links to child document pages
  if (mode === 'routes' && items && baseUrl) {
    if (items.length === 0) return <></>;

    return (
      <nav className={styles.toc}>
        <h3 className={styles.tocTitle}>Indice</h3>
        <ul className={styles.tocList}>
          {items.map(item => (
            <li
              key={item._id}
              className={styles.tocItem}
              style={{ '--depth': item.depth - 1 } as React.CSSProperties}
            >
              <Link href={`${baseUrl}/${item.slug}`} className={styles.tocLink}>
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  // Anchors mode: TOC with anchor links within same page
  if (mode === 'anchors' && sections) {
    const entries = tocSections(sections);

    if (entries.length === 0) return <></>;

    return (
      <nav className={styles.toc}>
        <h3 className={styles.tocTitle}>Indice</h3>
        <ul className={styles.tocList}>
          {entries.map(section => (
            <li
              key={section._id}
              className={`${styles.tocItem} ${activeSection === section.slug ? styles.active : ''}`}
              style={{ '--depth': section.depth || 0 } as React.CSSProperties}
            >
              <a
                href={`#${section.slug}`}
                className={styles.tocLink}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(section.slug);
                }}
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  // Hierarchical mode: Mixed links (external routes + anchors) in hierarchical structure
  if (mode === 'hierarchical' && childDocuments) {
    if (childDocuments.length === 0) return <></>;

    // Recursive function to render hierarchical structure
    const renderHierarchical = (docs: HierarchicalChild[], parentPath?: string): JSX.Element[] => {
      return docs.map(doc => {
        return (
          <li key={doc._id} className={styles.tocItem} style={{ '--depth': doc.depth - 1 } as React.CSSProperties}>
            {doc.hasOwnPage ? (
              <Link href={doc.path!} className={styles.tocLink}>
                {doc.title}
              </Link>
            ) : (
              // Anchor link (document will be embedded in parent)
              <a
                href={`${parentPath}#${doc.slug}`}
                className={styles.tocLink}
                onClick={(e) => {
                  e.preventDefault();
                  // Only scroll if we're already on the parent page
                  if (window.location.pathname === parentPath) {
                    scrollToSection(doc.slug);
                  } else {
                    // Navigate to parent page with anchor
                    window.location.href = `${parentPath}#${doc.slug}`;
                  }
                }}
              >
                {doc.title}
              </a>
            )}
            {/* Recursively render children */}
            {doc.children && doc.children.length > 0 && (
              <ul className={styles.tocList}>
                {renderHierarchical(doc.children, doc.hasOwnPage ? doc.path : parentPath)}
              </ul>
            )}
          </li>
        );
      });
    };

    return (
      <nav className={styles.toc}>
        <h3 className={styles.tocTitle}>Indice</h3>
        <ul className={styles.tocList}>
          {renderHierarchical(childDocuments, currentPath)}
        </ul>
      </nav>
    );
  }

  return <></>;
}
