/**
 * Categorie dei ticket
 *
 * Quelle che il giocatore sceglie aprendo un ticket. Reparto e priorità del ticket nascono dalla categoria.
 * Una categoria con ticket non si elimina: si disattiva (sparisce dal menu del giocatore, i ticket vecchi restano leggibili).
 */

import Head from 'next/head';
import React, { useState } from 'react';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { RichDescriptionField } from '@/components/locations/RichDescriptionField';
import { Modal } from '@/components/shared/Modal';
import { useCreateTicketCategory, useDeleteTicketCategory, useTicketCategories, useUpdateTicketCategory } from '@/hooks/api/useTicketCategories';
import { useConfirm } from '@/hooks/useConfirm';
import { useNotificationStore } from '@/store/notificationStore';
import { CATEGORY_DEPARTMENTS, CATEGORY_PRIORITIES, groupByDepartment, type TicketCategory, type TicketCategoryInput } from '@/lib/api/ticketCategories';
import styles from '@/styles/pages/Newspaper.module.scss';

const labelOf = (list: readonly { value: string; label: string }[], value: string): string =>
  list.find((x) => x.value === value)?.label ?? value;

const EMPTY: TicketCategoryInput = {
  value: '', label: '', description: '', descriptionHtml: '', department: 'general', defaultPriority: 'low',
  active: true, autoClose: false, autoCloseMessage: null, autoCloseDelaySeconds: 0,
};

const VALUE_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;

function Select({ label, value, options, onChange }: {
  label: string; value: string; options: readonly { value: string; label: string }[]; onChange: (v: string) => void;
}): React.ReactElement {
  return (
    <label className={styles.field}>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function CategoryModal({ category, onClose }: { category: TicketCategory | null; onClose: () => void }): React.ReactElement {
  const create = useCreateTicketCategory();
  const update = useUpdateTicketCategory();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const [form, setForm] = useState<TicketCategoryInput>(category ?? EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof TicketCategoryInput>(key: K, value: TicketCategoryInput[K]): void => setForm((f) => ({ ...f, [key]: value }));

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!category && !VALUE_PATTERN.test(form.value)) next.value = 'Minuscole, cifre e underscore, 3-40 caratteri, inizia con una lettera';
    if (form.label.trim().length < 2) next.label = 'L\'etichetta è obbligatoria';
    if (form.autoClose && !form.autoCloseMessage?.trim()) next.autoCloseMessage = 'Serve il messaggio da mandare alla chiusura';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async (): Promise<void> => {
    if (!validate()) return;
    const { value, ...rest } = form;
    const body = { ...rest, label: form.label.trim(), description: form.description.trim(), descriptionHtml: form.descriptionHtml, autoCloseMessage: form.autoClose ? form.autoCloseMessage?.trim() ?? null : null };
    try {
      if (category) await update.mutateAsync({ value: category.value, patch: body });
      else await create.mutateAsync({ value, ...body });
      addNotification({ type: 'success', message: category ? 'Categoria aggiornata' : 'Categoria creata' });
      onClose();
    } catch (err) {
      addNotification({ type: 'error', message: err instanceof Error ? err.message : 'Categoria non salvata' });
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="medium"
      title={category ? `Modifica «${category.label}»` : 'Nuova categoria'}
      footer={(
        <>
          <button type="button" className={styles.button} onClick={onClose}>Annulla</button>
          <button type="button" className={styles.primary} disabled={create.isPending || update.isPending} onClick={save}>Salva</button>
        </>
      )}
    >
      <div className={styles.form}>
        <label className={styles.field}>
          Valore (identificativo, non si cambia dopo)
          <input value={form.value} disabled={!!category} maxLength={40} onChange={(e) => set('value', e.target.value.toLowerCase())} />
          {errors.value && <span className={styles.error}>{errors.value}</span>}
        </label>
        <label className={styles.field}>
          Etichetta (la vede il giocatore)
          <input value={form.label} maxLength={80} onChange={(e) => set('label', e.target.value)} />
          {errors.label && <span className={styles.error}>{errors.label}</span>}
        </label>
        <RichDescriptionField
          label="Descrizione (la vede il giocatore scegliendo la categoria)"
          description={form.description}
          descriptionHtml={form.descriptionHtml}
          maxChars={600}
          imagesSupported={false}
          onChange={({ description, descriptionHtml }) => setForm((f) => ({ ...f, description, descriptionHtml }))}
        />
        <div className={styles.row}>
          <Select label="Reparto che la gestisce" value={form.department} options={CATEGORY_DEPARTMENTS} onChange={(v) => set('department', v)} />
          <Select label="Priorità iniziale" value={form.defaultPriority} options={CATEGORY_PRIORITIES} onChange={(v) => set('defaultPriority', v)} />
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} />
          Attiva (il giocatore può sceglierla)
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={form.autoClose} onChange={(e) => set('autoClose', e.target.checked)} />
          Chiudi in automatico dopo aver risposto
        </label>
        {form.autoClose && (
          <>
            <label className={styles.field}>
              Messaggio di chiusura
              <textarea rows={2} maxLength={500} value={form.autoCloseMessage ?? ''} onChange={(e) => set('autoCloseMessage', e.target.value)} />
              {errors.autoCloseMessage && <span className={styles.error}>{errors.autoCloseMessage}</span>}
            </label>
            <label className={styles.field}>
              Secondi di attesa prima della chiusura
              <input type="number" min={0} value={form.autoCloseDelaySeconds} onChange={(e) => set('autoCloseDelaySeconds', Math.max(0, Number(e.target.value) || 0))} />
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}

export default function TicketCategoriesPage(): React.ReactElement {
  const { data, isLoading, error } = useTicketCategories();
  const [editing, setEditing] = useState<TicketCategory | 'new' | null>(null);
  const update = useUpdateTicketCategory();
  const remove = useDeleteTicketCategory();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const { confirm, ConfirmDialogComponent } = useConfirm();

  const notifyError = (err: unknown, fallback: string): void => {
    addNotification({ type: 'error', message: err instanceof Error ? err.message : fallback });
  };

  const toggle = async (c: TicketCategory): Promise<void> => {
    try {
      await update.mutateAsync({ value: c.value, patch: { active: !c.active } });
    } catch (err) {
      notifyError(err, 'Categoria non salvata');
    }
  };

  const handleDelete = async (c: TicketCategory): Promise<void> => {
    const ok = await confirm({ title: 'Eliminare la categoria?', message: `«${c.label}» sparisce per sempre. Non ha ticket, quindi nessun ticket ne risente.`, type: 'danger', confirmLabel: 'Elimina' });
    if (!ok) return;
    try {
      await remove.mutateAsync(c.value);
      addNotification({ type: 'success', message: 'Categoria eliminata' });
    } catch (err) {
      notifyError(err, 'Eliminazione non riuscita');
    }
  };

  return (
    <ManagementLayout>
      <Head><title>Categorie ticket · Ten Penny Novels</title></Head>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1>Categorie ticket</h1>
          <button type="button" className={styles.primary} onClick={() => setEditing('new')}>Nuova categoria</button>
        </header>
        <p className={styles.hint}>
          Il giocatore sceglie fra le categorie attive aprendo un ticket; reparto e priorità del ticket nascono dalla categoria.
          Una categoria con ticket si disattiva, non si elimina.
        </p>
        {isLoading && <LoadingSpinner />}
        {error && <p>{error instanceof Error ? error.message : 'Errore'}</p>}
        {data && (
          <>
            <table className={styles.table}>
              <thead>
                <tr><th>Etichetta</th><th>Valore</th><th>Priorità</th><th>Ticket</th><th>Stato</th><th /></tr>
              </thead>
              <tbody>
                {groupByDepartment(data).map((group) => (
                  <React.Fragment key={group.department}>
                    <tr className={styles.groupRow}>
                      <th colSpan={6} scope="colgroup">{labelOf(CATEGORY_DEPARTMENTS, group.department)} ({group.items.length})</th>
                    </tr>
                {group.items.map((c) => (
                  <tr key={c.value}>
                    <td className={styles.text}>{c.label}{c.description && <><br /><small>{c.description}</small></>}</td>
                    <td><code>{c.value}</code></td>
                    <td>{labelOf(CATEGORY_PRIORITIES, c.defaultPriority)}</td>
                    <td>{c.ticketCount}</td>
                    <td><span className={`${styles.badge} ${c.active ? styles.active : styles.expired}`}>{c.active ? 'Attiva' : 'Disattivata'}</span></td>
                    <td>
                      <div className={styles.actions}>
                        <button type="button" className={styles.button} onClick={() => setEditing(c)}>Modifica</button>
                        <button type="button" className={styles.button} onClick={() => toggle(c)}>{c.active ? 'Disattiva' : 'Attiva'}</button>
                        {c.ticketCount === 0 && <button type="button" className={styles.danger} onClick={() => handleDelete(c)}>Elimina</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            {data.length === 0 && <p>Nessuna categoria: i giocatori non possono aprire ticket.</p>}
          </>
        )}
        {editing && <CategoryModal key={editing === 'new' ? 'new' : editing.value} category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        {ConfirmDialogComponent}
      </div>
    </ManagementLayout>
  );
}
