/**
 * Create Ticket Modal Component
 *
 * Form for creating new support tickets. Two rendering modes:
 * - 'overlay' (default): floating dialog with scrim, per l'uso da un punto
 *   qualsiasi della UI (es. BackgroundTab/DiarioTab) senza un pannello
 *   ticket sotto a cui tornare.
 * - 'inline': nessun overlay/scrim, pensato per essere incorporato in un
 *   pannello che gestisce già la propria navigazione (oggi non usata: il popup Ticket ha il suo form in TicketsApp),
 *   con un header "← Torna alla lista" al posto della card fluttuante.
 *
 * @module components/tickets/CreateTicketModal
 */

'use client';

import { useState } from 'react';

import { RichDescription } from '@/components/shared/RichDescription';
import { useTicketCategories, useCreateTicket, type TicketCategory } from '@/hooks/useTickets';
import styles from '@/styles/components/tickets/CreateTicketModal.module.scss';
import { backdropClose } from '@/lib/utils/backdrop';
import { useEscapeKey } from '@/hooks/useEscapeKey';

interface CreateTicketModalProps {
  onClose: () => void;
  /** Titolo precompilato (es. richieste generate da un punto specifico della UI) */
  initialTitle?: string;
  /** Descrizione precompilata */
  initialContent?: string;
  /** @default 'overlay' */
  variant?: 'overlay' | 'inline';
}

const DEPARTMENT_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['administration', 'Amministrazione'],
  ['master', 'Master'],
  ['moderation', 'Moderazione'],
  ['technical', 'Tecnico'],
  ['general', 'Generale'],
];

/** Categorie raggruppate per reparto che le gestisce; un reparto sconosciuto finisce in «Altro». */
export function groupCategories(list: TicketCategory[]): { department: string; label: string; items: TicketCategory[] }[] {
  const known = new Set(DEPARTMENT_LABELS.map(([d]) => d));
  const groups = DEPARTMENT_LABELS.map(([department, label]) => ({ department, label, items: list.filter((c) => c.department === department) }));
  groups.push({ department: 'other', label: 'Altro', items: list.filter((c) => !c.department || !known.has(c.department)) });
  return groups.filter((g) => g.items.length > 0);
}

export function CreateTicketModal({ onClose, initialTitle = '', initialContent = '', variant = 'overlay' }: CreateTicketModalProps) {
  useEscapeKey(onClose, variant === 'overlay');
  const [title, setTitle] = useState(initialTitle);
  const [category, setCategory] = useState('');
  const [content, setContent] = useState(initialContent);

  const { data: categories = [], isLoading: loadingCategories } = useTicketCategories();
  const selectedCategory = categories.find((c) => c.value === category);
  const createTicket = useCreateTicket();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim() || !category || !content.trim()) {
      alert('Compila tutti i campi obbligatori');
      return;
    }

    try {
      await createTicket.mutateAsync({
        title: title.trim(),
        category,
        content: content.trim()
      });

      alert('Ticket creato con successo!');
      onClose();
    } catch (error: any) {
      alert(error.message || 'Errore nella creazione del ticket');
    }
  };

  const canSubmit = !createTicket.isPending && !!title.trim() && !!category && !!content.trim();

  const form = (
    <form onSubmit={handleSubmit}>
      {/* Category */}
      <div className={styles.field}>
        <label className={styles.label} htmlFor="ticket-category">
          Categoria *
        </label>
        {loadingCategories ? (
          <p className={styles.loadingText}>Caricamento categorie...</p>
        ) : (
          <select
            id="ticket-category"
            aria-describedby={selectedCategory?.description ? 'ticket-category-hint' : undefined}
            className={styles.select}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            required
          >
            <option value="">Seleziona una categoria</option>
            {groupCategories(categories).map((group) => (
              <optgroup key={group.department} label={group.label}>
                {group.items.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        {selectedCategory?.description && (
          <RichDescription id="ticket-category-hint" className={styles.hint} text={selectedCategory.description} html={selectedCategory.descriptionHtml} />
        )}
      </div>

      {/* Title */}
      <div className={styles.field}>
        <label className={styles.label} htmlFor="ticket-title">
          Titolo *
        </label>
        <input
          id="ticket-title"
          className={styles.input}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={100}
          required
          placeholder="Descrivi brevemente il problema"
        />
        <p className={styles.hintRight}>
          {title.length}/100
        </p>
      </div>

      {/* Content */}
      <div className={styles.fieldLarge}>
        <label className={styles.label} htmlFor="ticket-content">
          Descrizione *
        </label>
        <textarea
          id="ticket-content"
          className={styles.textarea}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={5000}
          required
          placeholder="Descrivi dettagliatamente la tua richiesta o problema..."
        />
        <p className={styles.hintRight}>
          {content.length}/5000
        </p>
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={onClose}
          disabled={createTicket.isPending}
        >
          Annulla
        </button>
        <button
          type="submit"
          className={styles.btnPrimary}
          disabled={!canSubmit}
        >
          {createTicket.isPending ? 'Creazione...' : 'Invia Richiesta'}
        </button>
      </div>
    </form>
  );

  if (variant === 'inline') {
    return (
      <div className={styles.root}>
        <div className={styles.header}>
          <button type="button" onClick={onClose} className={styles.backBtn}>
            ← Torna alla lista
          </button>
          <h2 className={styles.title}>
            Nuovo Ticket
          </h2>
        </div>

        <div className={styles.formArea}>
          {form}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.overlay} role="presentation" onClick={backdropClose(onClose)}>
      <div className={styles.dialog}>
        <h2 className={styles.dialogTitle}>
          Nuovo Ticket
        </h2>
        {form}
      </div>
    </div>
  );
}
