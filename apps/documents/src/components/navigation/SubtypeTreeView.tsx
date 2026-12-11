/**
 * SubtypeTreeView Component
 *
 * Renders subtypes with hierarchical document tree navigation.
 * Ogni documento è sempre un link navigabile (mostra il proprio contenuto,
 * se ne ha) e, se ha figli, ha ANCHE un pulsante separato per
 * espandere/comprimere il sottoalbero - le due azioni sono indipendenti.
 * Un documento padre con contenuto proprio (es. una FAQ con una singola
 * sotto-pagina di approfondimento) non deve sparire dietro il solo toggle.
 * Icons, badges, indentation matching management tree.
 *
 * @module components/navigation/SubtypeTreeView
 * @since 2.0.0
 */

import Link from 'next/link';
import { useState, useEffect, useRef, useCallback, type CSSProperties } from 'react';

import type { DocumentSubtype, SubtypeDocument } from '@/types/document';

import styles from './RouteTreeView.module.scss';

interface SubtypeTreeViewProps {
  subtypes: DocumentSubtype[];
  type: string;
  currentPath: string;
}

export function SubtypeTreeView({ subtypes, type, currentPath }: SubtypeTreeViewProps) {
  // Stato solo in memoria: il layout sta in `_app`, quindi sopravvive alla
  // navigazione client-side. Niente localStorage: sovrascriveva
  // `expandedByDefault` deciso dal gestionale.
  const [expandedDocs, setExpandedDocs] = useState<Set<string>>(() => new Set());
  const [expandedSubtypes, setExpandedSubtypes] = useState<Set<string>>(
    () => new Set(subtypes.filter(s => s.expandedByDefault).map(s => s._id)),
  );
  // Sottotipi già visti: il componente resta montato quando si cambia sezione
  // (ambientazione ↔ regolamento) o arrivano dati nuovi, quindi l'inizializzatore
  // sopra non basta. Un sottotipo mai visto prima si apre se `expandedByDefault`;
  // quelli già visti non si toccano, per non annullare le scelte dell'utente.
  const seenSubtypes = useRef<Set<string>>(new Set(subtypes.map(s => s._id)));

  const docContainsActivePath = useCallback((doc: SubtypeDocument): boolean => {
    const docPath = `/${type}/${doc.path}`;
    if (currentPath === docPath || currentPath.startsWith(`${docPath}/`)) return true;
    return doc.children?.some(child => docContainsActivePath(child)) ?? false;
  }, [type, currentPath]);

  const subtypeContainsActivePath = useCallback((subtype: DocumentSubtype): boolean => {
    return (subtype.documents || []).some(doc => docContainsActivePath(doc));
  }, [docContainsActivePath]);

  useEffect(() => {
    setExpandedDocs(prev => {
      const next = new Set(prev);
      subtypes.forEach(s => {
        const walk = (docs: SubtypeDocument[]) => {
          docs.forEach(doc => {
            if (doc.children && doc.children.length > 0 && docContainsActivePath(doc)) {
              next.add(doc._id);
              walk(doc.children);
            }
          });
        };
        walk(s.documents || []);
      });
      return next;
    });

    setExpandedSubtypes(prev => {
      const next = new Set(prev);
      subtypes.forEach(s => {
        if (!seenSubtypes.current.has(s._id)) {
          seenSubtypes.current.add(s._id);
          if (s.expandedByDefault) next.add(s._id);
        }
        if (subtypeContainsActivePath(s)) {
          next.add(s._id);
        }
      });
      return next;
    });
  }, [currentPath, subtypes, docContainsActivePath, subtypeContainsActivePath]);

  const toggle = (id: string, setter: React.Dispatch<React.SetStateAction<Set<string>>>) => {
    setter(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderDocNode = (doc: SubtypeDocument, depth: number) => {
    const hasChildren = doc.children && doc.children.length > 0;
    const isExpanded = expandedDocs.has(doc._id);
    const docPath = `/${type}/${doc.path}`;
    const isActive = currentPath === docPath || currentPath.startsWith(`${docPath}/`);

    return (
      <div key={doc._id}>
        <div
          className={styles.documentNode}
          style={{ '--depth': depth } as CSSProperties}
        >
          <div className={styles.documentRow}>
            {hasChildren && (
              <button
                type="button"
                className={styles.expandButton}
                onClick={(e) => {
                  // Non deve navigare: è un'azione indipendente dal link sotto.
                  e.preventDefault();
                  e.stopPropagation();
                  toggle(doc._id, setExpandedDocs);
                }}
                aria-label={isExpanded ? 'Comprimi' : 'Espandi'}
              >
                {isExpanded ? '▼' : '▶'}
              </button>
            )}
            <Link
              href={docPath}
              className={`${styles.docLink} ${isActive ? styles.active : ''}`}
            >
              <span className={styles.docTitle} title={doc.title}>{doc.title}</span>
              {!doc.isPublic && <span className={styles.privateBadge}>🔒</span>}
            </Link>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className={styles.children}>
            {doc.children!.map(child => renderDocNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={styles.routeTree}>
      {subtypes.map((subtype) => {
        const docs = subtype.documents || [];

        const isSubtypeExpanded = expandedSubtypes.has(subtype._id);

        return (
          <div key={subtype._id} className={styles.subtypeGroup}>
            <button
              type="button"
              className={`${styles.subtypeLabel} ${isSubtypeExpanded ? styles.expanded : ''}`}
              onClick={() => toggle(subtype._id, setExpandedSubtypes)}
            >
              {subtype.title}
            </button>

            {isSubtypeExpanded && docs.map(doc => renderDocNode(doc, 0))}
          </div>
        );
      })}
    </div>
  );
}
