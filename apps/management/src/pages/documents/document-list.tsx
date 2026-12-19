/**
 * Document List Page
 *
 * Shows documents as primary tree structure
 * Actions: create/edit/toggle/delete documents
 */

import React, { useState, useEffect, useMemo } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { DocumentTreeView } from '@/components/documents/DocumentTreeView';
import { EditDocumentModal } from '@/components/documents/EditDocumentModal';
import { HierarchicalDocumentEditor } from '@/components/documents/HierarchicalDocumentEditor';
import { CreateDocumentModal } from '@/components/documents/CreateDocumentModal';
import { useConfirm } from '@/hooks/useConfirm';
import {
  useDocuments,
  useSubtypes,
  useMoveDocument,
  useDeleteDocument,
  useToggleDocumentVisibility,
  useToggleDocumentDraft,
  useToggleDocumentPublic
} from '@/hooks/api/useDocuments';
import { useNotificationStore } from '@/store/notificationStore';
import { useURLFilter } from '@/hooks/useURLFilter';
import { setFilterInHash } from '@/lib/utils/urlFilters';
import type { MoveTarget } from '@/lib/documentTree';
import type { DocumentTreeNode, DocumentType } from '@/types/api/Document';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LABELS } from '@/types/api/Document';
import styles from '@/styles/pages/DocumentList.module.scss';

export default function DocumentList() {
  const router = useRouter();
  const urlFilter = useURLFilter<{ type?: DocumentType }>();
  const typeFilter = urlFilter?.type || 'ambientazione';
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  // `?edit=<id>` (dalla Revisione canone) apre subito la modifica di quel documento.
  const editParam = typeof router.query.edit === 'string' ? router.query.edit : null;
  useEffect(() => {
    if (!router.isReady || !editParam) return;
    setSelectedDocId(editParam);
    setEditModalOpen(true);
    void router.replace(router.pathname, undefined, { shallow: true });
  }, [router, editParam]);
  const [hierarchicalEditorOpen, setHierarchicalEditorOpen] = useState(false);
  const [hierarchicalRootId, setHierarchicalRootId] = useState<string | null>(null);
  const [createDocModalOpen, setCreateDocModalOpen] = useState(false);
  const [selectedParentDocId, setSelectedParentDocId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [activeSubtypeIds, setActiveSubtypeIds] = useState<Set<string> | null>(null);

  const { data, isLoading, error } = useDocuments({ type: typeFilter });
  const { data: subtypes = [] } = useSubtypes(typeFilter);
  const moveDocument = useMoveDocument();
  const deleteDocument = useDeleteDocument();
  const toggleDocumentVisibility = useToggleDocumentVisibility();
  const toggleDocumentDraft = useToggleDocumentDraft();
  const toggleDocumentPublic = useToggleDocumentPublic();
  const { confirm, ConfirmDialogComponent } = useConfirm();
  const addNotification = useNotificationStore(state => state.addNotification);

  useEffect(() => {
    if (!urlFilter?.type) {
      setFilterInHash({ type: 'ambientazione' });
    }
  }, []);

  useEffect(() => {
    setActiveSubtypeIds(null);
  }, [typeFilter]);

  const toggleSubtype = (subtypeId: string) => {
    setActiveSubtypeIds(prev => {
      const current = prev ?? new Set(subtypes.map(s => s._id));
      const next = new Set(current);
      if (next.has(subtypeId)) {
        next.delete(subtypeId);
      } else {
        next.add(subtypeId);
      }
      return next;
    });
  };

  const filteredDocuments = useMemo(() => {
    const docs = data?.data ?? [];
    const active = activeSubtypeIds ?? new Set(subtypes.map(s => s._id));
    const bySubtype = active.size !== subtypes.length;
    const q = search.trim().toLowerCase();
    if (!bySubtype && !q) return docs;

    // Un documento resta se corrisponde lui o un suo discendente (così il percorso fino al risultato si vede).
    const filterTree = (nodes: DocumentTreeNode[]): DocumentTreeNode[] =>
      nodes.flatMap(node => {
        const children = filterTree(node.children);
        const subtypeOk = !bySubtype || (node.subtype && active.has(node.subtype._id));
        const textOk = !q || `${node.title} ${node.path ?? ''}`.toLowerCase().includes(q);
        return (subtypeOk && textOk) || (children.length > 0 && (subtypeOk || bySubtype)) ? [{ ...node, children }] : [];
      });

    return filterTree(docs);
  }, [data?.data, activeSubtypeIds, subtypes, search]);

  const handleTypeFilterChange = (type: DocumentType) => {
    setFilterInHash({ type });
  };

  const handleCreateChildDocument = (parentDocId: string) => {
    setSelectedParentDocId(parentDocId);
    setCreateDocModalOpen(true);
  };

  const handleMoveDocument = async (documentId: string, target: MoveTarget) => {
    try {
      await moveDocument.mutateAsync({ documentId, ...target });
      addNotification({ type: 'success', message: 'Documento spostato' });
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nello spostamento del documento'
      });
    }
  };

  const handleEditDocument = (documentId: string) => {
    setSelectedDocId(documentId);
    setEditModalOpen(true);
  };

  const handleEditDocumentHierarchical = (documentId: string) => {
    setHierarchicalRootId(documentId);
    setHierarchicalEditorOpen(true);
  };

  const handleDeleteDocument = async (documentId: string) => {
    const confirmed = await confirm({
      title: 'Conferma Eliminazione',
      message: 'Eliminare questo documento? Viene archiviato in «Record Cancellati» e sparisce dal sito. Se ha sottodocumenti il sistema rifiuta: spostali o eliminali prima.'
    });

    if (!confirmed) return;

    try {
      await deleteDocument.mutateAsync(documentId);
      addNotification({ type: 'success', message: 'Documento eliminato con successo' });
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'eliminazione'
      });
    }
  };

  const handleToggleDocumentVisibility = async (documentId: string) => {
    try {
      await toggleDocumentVisibility.mutateAsync(documentId);
      addNotification({ type: 'success', message: 'Visibilità documento aggiornata' });
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento'
      });
    }
  };

  const handleToggleDocumentDraft = async (documentId: string) => {
    try {
      await toggleDocumentDraft.mutateAsync(documentId);
      addNotification({ type: 'success', message: 'Stato bozza aggiornato' });
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento'
      });
    }
  };

  const handleToggleDocumentPublic = async (documentId: string) => {
    try {
      await toggleDocumentPublic.mutateAsync(documentId);
      addNotification({ type: 'success', message: 'Visibilità pubblica aggiornata' });
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento'
      });
    }
  };

  if (error) {
    return (
      <ManagementLayout>
        <div className={styles.errorContainer}>
          <h2>Errore nel caricamento documenti</h2>
          <p>{error instanceof Error ? error.message : 'Errore sconosciuto'}</p>
          <button onClick={() => window.location.reload()}>Riprova</button>
        </div>
      </ManagementLayout>
    );
  }

  return (
    <ManagementLayout>
      <Head>
        <title>Gestione Documenti · Ten Penny Novels</title>
      </Head>

      <div className={styles.documentList}>
        <header className={styles.header}>
          <div>
            <h1>Gestione Documenti</h1>
            <p>{data?.totalItems ?? 0} {data?.totalItems === 1 ? 'documento' : 'documenti'} di {DOCUMENT_TYPE_LABELS[typeFilter].replace(/^\S+\s/, '').toLowerCase()}</p>
          </div>
          <div className={styles.headerActions}>
            <button
              className={styles.createButton}
              onClick={() => {
                setSelectedParentDocId(null);
                setCreateDocModalOpen(true);
              }}
            >
              + Crea Documento
            </button>
          </div>
        </header>

        {/* Type Filters */}
        <div className={styles.filters}>
          {DOCUMENT_TYPES.map(type => (
            <button
              key={type}
              className={`${styles.filterButton} ${typeFilter === type ? styles.active : ''}`}
              onClick={() => handleTypeFilterChange(type)}
            >
              {DOCUMENT_TYPE_LABELS[type]}
            </button>
          ))}
        </div>

        <div className={styles.filters}>
          <input
            type="search"
            aria-label="Cerca un documento"
            placeholder="Cerca per titolo o percorso…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Subtype Filters */}
        {subtypes.length > 0 && (
          <div className={styles.subtypeFilters}>
            {subtypes.map(st => {
              const active = activeSubtypeIds ?? new Set(subtypes.map(s => s._id));
              const isActive = active.has(st._id);
              return (
                <button
                  key={st._id}
                  className={`${styles.subtypeButton} ${isActive ? styles.active : ''}`}
                  onClick={() => toggleSubtype(st._id)}
                >
                  {st.title}
                </button>
              );
            })}
          </div>
        )}

        {/* Tree View */}
        {isLoading ? (
          <div className={styles.loading}>Caricamento...</div>
        ) : (
          <DocumentTreeView
            documents={filteredDocuments}
            onCreateChildDocument={handleCreateChildDocument}
            onEditDocument={handleEditDocument}
            onEditDocumentHierarchical={handleEditDocumentHierarchical}
            onDeleteDocument={handleDeleteDocument}
            onToggleDocumentVisibility={handleToggleDocumentVisibility}
            onToggleDocumentDraft={handleToggleDocumentDraft}
            onToggleDocumentPublic={handleToggleDocumentPublic}
            onMoveDocument={handleMoveDocument}
            filtered={search.trim() !== ''}
          />
        )}

        {ConfirmDialogComponent}

        {editModalOpen && selectedDocId && (
          <EditDocumentModal
            documentId={selectedDocId}
            isOpen={editModalOpen}
            onClose={() => {
              setEditModalOpen(false);
              setSelectedDocId(null);
            }}
          />
        )}

        {hierarchicalEditorOpen && hierarchicalRootId && (
          <HierarchicalDocumentEditor
            rootDocumentId={hierarchicalRootId}
            isOpen={hierarchicalEditorOpen}
            onClose={() => {
              setHierarchicalEditorOpen(false);
              setHierarchicalRootId(null);
            }}
          />
        )}

        {createDocModalOpen && (
          <CreateDocumentModal
            isOpen={createDocModalOpen}
            onClose={() => {
              setCreateDocModalOpen(false);
              setSelectedParentDocId(null);
            }}
            type={typeFilter}
            preselectedParentDocId={selectedParentDocId}
            onDocumentCreated={(documentId) => {
              setCreateDocModalOpen(false);
              setSelectedParentDocId(null);
              handleEditDocument(documentId);
            }}
          />
        )}
      </div>
    </ManagementLayout>
  );
}
