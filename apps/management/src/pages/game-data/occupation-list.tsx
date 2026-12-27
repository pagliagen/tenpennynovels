import { RichDescriptionField } from '@/components/locations/RichDescriptionField';
import { isUploadedOccupationImage, occupationImageSrc } from '@/lib/utils/occupationImage';
import React, { useState, useMemo, useCallback } from 'react';
import Head from 'next/head';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { ConfigurableDataTable } from '@/components/shared/ConfigurableDataTable';
import { Modal } from '@/components/shared/Modal';
import { TabbedForm } from '@/components/shared/TabbedForm';
import { FormField } from '@/components/shared/FormField';
import { ImageUploader } from '@/components/shared/ImageUploader';
import { useConfirm } from '@/hooks/useConfirm';
import { useTableConfig } from '@/hooks/useTableConfig';
import { useTableFilters } from '@/hooks/useTableFilters';
import {
  useOccupations, useCreateOccupation, useUpdateOccupation, useDeleteOccupation
} from '@/hooks/api/useOccupations';
import { useSkills } from '@/hooks/api/useSkills';
import { useNotificationStore } from '@/store/notificationStore';
import type { SkillGroup, Occupation, OccupationListParams, CreateOccupationData, OccupationCategory, PopulatedSkillRef } from '@/types/api/Occupation';
import type { Skill as SkillItem } from '@/types/api/Skill';
import styles from '@/styles/pages/OccupationList.module.scss';

const CATEGORY_OPTIONS: { value: OccupationCategory; label: string }[] = [
  { value: 'avventurieri', label: 'Avventurieri' },
  { value: 'arti_creative', label: 'Arti Creative' },
  { value: 'artisti_spettacolo', label: 'Artisti e Spettacolo' },
  { value: 'sport', label: 'Sport' },
  { value: 'affari', label: 'Affari' },
  { value: 'religiosi', label: 'Religiosi' },
  { value: 'criminali', label: 'Criminali' },
  { value: 'giornalismo', label: 'Giornalismo' },
  { value: 'lavoro_rurale', label: 'Lavoro Rurale' },
  { value: 'lavoro_urbano', label: 'Lavoro Urbano' },
  { value: 'tutori_ordine', label: "Tutori dell'Ordine" },
  { value: 'professione_legale', label: 'Professione Legale' },
  { value: 'operatori_sanitari', label: 'Operatori Sanitari' },
  { value: 'salute_mentale', label: 'Salute Mentale' },
  { value: 'forze_armate', label: 'Forze Armate' },
  { value: 'politica', label: 'Politica' },
  { value: 'studiosi', label: 'Studiosi' },
  { value: 'professioni_varie', label: 'Professioni Varie' },
];

interface FormSlot {
  group: SkillGroup | ''; // '' = elenco esplicito di skill
  options: string[]; // skill IDs
}

const SLOT_TYPES: { value: SkillGroup | ''; label: string }[] = [
  { value: '', label: 'Elenco di skill' },
  { value: 'accademiche', label: 'Accademica a scelta' },
  { value: 'arti_mestieri', label: 'Arti e mestieri a scelta' },
];

interface FormBonusSkill {
  skillId: string;
  bonusValue: number;
}

interface FormData {
  name: string;
  description: string;
  descriptionHtml?: string;
  category: OccupationCategory;
  contacts: string;
  earnings: string;
  requiredSkillSlots: FormSlot[];
  bonusSkills: FormBonusSkill[];
  image?: string;
  isActive: boolean;
}

const EMPTY_FORM: FormData = {
  name: '', description: '', descriptionHtml: '', category: 'professioni_varie',
  contacts: '', earnings: '',
  requiredSkillSlots: [], bonusSkills: [], isActive: true,
};

function getSkillId(ref: PopulatedSkillRef | string): string {
  return typeof ref === 'object' ? ref._id : ref;
}

export default function OccupationList() {
  const { filters, params, setParams, handleFilterChange } = useTableFilters<OccupationListParams>({
    page: 1, pageSize: 25,
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOccupation, setEditingOccupation] = useState<Occupation | null>(null);
  const [formData, setFormData] = useState<FormData>(EMPTY_FORM);

  const { data, isLoading, error } = useOccupations(params);
  const tableConfig = useTableConfig('occupation-list');
  const createOccupation = useCreateOccupation();
  const updateOccupation = useUpdateOccupation();
  const deleteOccupation = useDeleteOccupation();
  const { confirmWithInput, ConfirmDialogComponent } = useConfirm();
  const addNotification = useNotificationStore(s => s.addNotification);

  // Load all skills for dropdowns
  const { data: skillsData } = useSkills({ pageSize: 300 });
  const allSkills: SkillItem[] = useMemo(() => {
    const items = skillsData?.data?.skills ?? [];
    return [...items].sort((a, b) => a.name.localeCompare(b.name));
  }, [skillsData]);

  const visibleColumns = useMemo(() => {
    if (!tableConfig.config) return [];
    return tableConfig.config.columns.filter(c => tableConfig.columnVisibility[c.key] !== false);
  }, [tableConfig.config, tableConfig.columnVisibility]);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setEditingOccupation(null);
    setFormData(EMPTY_FORM);
  }, []);

  const openCreateModal = useCallback(() => {
    setEditingOccupation(null);
    setFormData(EMPTY_FORM);
    setModalOpen(true);
  }, []);

  const openEditModal = useCallback((occ: Occupation) => {
    setEditingOccupation(occ);
    setFormData({
      name: occ.name,
      description: occ.description,
      descriptionHtml: occ.descriptionHtml || '',
      category: occ.category,
      contacts: occ.contacts,
      earnings: occ.earnings,
      requiredSkillSlots: (occ.requiredSkillSlots || []).map(slot => ({
        group: slot.group ?? '',
        options: slot.options.map(o => getSkillId(o)),
      })),
      bonusSkills: (occ.bonusSkills || []).map(bs => ({
        skillId: getSkillId(bs.skillId),
        bonusValue: bs.bonusValue,
      })),
      image: occ.image || '',
      isActive: occ.isActive,
    });
    setModalOpen(true);
  }, []);

  const handleChange = useCallback((field: string, value: unknown) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  }, []);

  // --- Slot management ---
  const addSlot = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      requiredSkillSlots: [...prev.requiredSkillSlots, { group: '', options: [''] }],
    }));
  }, []);

  const removeSlot = useCallback((slotIdx: number) => {
    setFormData(prev => ({
      ...prev,
      requiredSkillSlots: prev.requiredSkillSlots.filter((_, i) => i !== slotIdx),
    }));
  }, []);

  const setSlotGroup = useCallback((slotIdx: number, group: SkillGroup | '') => {
    setFormData(prev => {
      const slots = [...prev.requiredSkillSlots];
      slots[slotIdx] = { group, options: group ? [] : [''] };
      return { ...prev, requiredSkillSlots: slots };
    });
  }, []);

  const setSlotOption = useCallback((slotIdx: number, optIdx: number, skillId: string) => {
    setFormData(prev => {
      const slots = [...prev.requiredSkillSlots];
      const options = [...slots[slotIdx].options];
      options[optIdx] = skillId;
      slots[slotIdx] = { ...slots[slotIdx], options };
      return { ...prev, requiredSkillSlots: slots };
    });
  }, []);

  const addSlotOption = useCallback((slotIdx: number) => {
    setFormData(prev => {
      const slots = [...prev.requiredSkillSlots];
      slots[slotIdx] = { ...slots[slotIdx], options: [...slots[slotIdx].options, ''] };
      return { ...prev, requiredSkillSlots: slots };
    });
  }, []);

  const removeSlotOption = useCallback((slotIdx: number, optIdx: number) => {
    setFormData(prev => {
      const slots = [...prev.requiredSkillSlots];
      const options = slots[slotIdx].options.filter((_, i) => i !== optIdx);
      if (options.length === 0) {
        return { ...prev, requiredSkillSlots: slots.filter((_, i) => i !== slotIdx) };
      }
      slots[slotIdx] = { ...slots[slotIdx], options };
      return { ...prev, requiredSkillSlots: slots };
    });
  }, []);

  // --- Bonus skills management ---
  const addBonusSkill = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      bonusSkills: [...prev.bonusSkills, { skillId: '', bonusValue: 30 }],
    }));
  }, []);

  const removeBonusSkill = useCallback((idx: number) => {
    setFormData(prev => ({
      ...prev,
      bonusSkills: prev.bonusSkills.filter((_, i) => i !== idx),
    }));
  }, []);

  const setBonusSkillField = useCallback((idx: number, field: 'skillId' | 'bonusValue', value: string | number) => {
    setFormData(prev => {
      const skills = [...prev.bonusSkills];
      skills[idx] = { ...skills[idx], [field]: value };
      return { ...prev, bonusSkills: skills };
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: CreateOccupationData = {
      name: formData.name,
      description: formData.description,
      descriptionHtml: formData.descriptionHtml,
      category: formData.category,
      contacts: formData.contacts,
      earnings: formData.earnings,
      requiredSkillSlots: formData.requiredSkillSlots
        .filter(s => s.group || s.options.some(o => o))
        .map(s => (s.group
          ? { group: s.group, options: [] }
          : { options: s.options.filter(o => o) })),
      bonusSkills: formData.bonusSkills
        .filter(bs => bs.skillId)
        .map(bs => ({ skillId: bs.skillId, bonusValue: bs.bonusValue })),
      image: formData.image,
      isActive: formData.isActive,
    };
    try {
      if (editingOccupation) {
        await updateOccupation.mutateAsync({
          id: editingOccupation._id, data: { ...payload, reason: 'Aggiornamento da gestionale' },
        });
        addNotification({ type: 'success', message: `Occupazione "${formData.name}" aggiornata` });
      } else {
        await createOccupation.mutateAsync(payload);
        addNotification({ type: 'success', message: `Occupazione "${formData.name}" creata` });
      }
      closeModal();
    } catch (err) {
      addNotification({
        type: 'error',
        message: err instanceof Error ? err.message : 'Errore nel salvataggio',
      });
    }
  };

  const handleAction = async (action: string, occ: Occupation) => {
    try {
      if (action === 'edit') {
        openEditModal(occ);
      } else if (action === 'delete') {
        const { confirmed, inputValue } = await confirmWithInput({
          title: `Elimina «${occ.name}»`,
          message: "Se nessun personaggio la usa viene eliminata. Se qualcuno la usa viene solo disattivata (non si può più scegliere, ma i personaggi la mantengono).",
          type: 'danger',
          confirmLabel: 'Elimina',
          input: { placeholder: "Motivo dell'eliminazione (obbligatorio)", required: true, multiline: true },
        });
        if (confirmed && inputValue) {
          const result = await deleteOccupation.mutateAsync({ id: occ._id, reason: inputValue });
          addNotification({ type: 'success', message: result.message || `Occupazione "${occ.name}" eliminata` });
        }
      }
    } catch (err) {
      addNotification({
        type: 'error',
        message: err instanceof Error ? err.message : "Errore nell'esecuzione azione",
      });
    }
  };

  const handlePageChange = (page: number) => setParams(prev => ({ ...prev, page }));
  const handlePageSizeChange = (pageSize: number) => setParams(prev => ({ ...prev, pageSize, page: 1 }));
  const handleSortChange = (sortBy: string, sortOrder: 'asc' | 'desc') =>
    setParams(prev => ({ ...prev, sortBy, sortOrder, page: 1 }));

  const isSaving = createOccupation.isPending || updateOccupation.isPending;
  // `imageDisplay` è solo per la tabella: il percorso del gioco o l'URL della CDN, comunque apribile da qui.
  const occupations = (data?.list ?? []).map((occ) => ({ ...occ, imageDisplay: occupationImageSrc(occ.image) }));
  const totalItems = data?.pagination?.totalItems ?? 0;

  if (error) {
    return (
      <ManagementLayout>
        <div className={styles.errorContainer}>
          <h2>Errore nel caricamento occupazioni</h2>
          <p>{error instanceof Error ? error.message : 'Errore sconosciuto'}</p>
          <button onClick={() => window.location.reload()}>Riprova</button>
        </div>
      </ManagementLayout>
    );
  }

  return (
    <ManagementLayout>
      <Head><title>Occupazioni · Ten Penny Novels</title></Head>
      <div className={styles.occupationList}>
        <header className={styles.header}>
          <div>
            <h1>Gestione Occupazioni</h1>
            <p>{isLoading ? 'Caricamento…' : `${totalItems} ${totalItems === 1 ? 'occupazione' : 'occupazioni'}`}</p>
          </div>
          <div className={styles.headerActions}>
            <button className={styles.createButton} onClick={openCreateModal}>
              + Nuova Occupazione
            </button>
          </div>
        </header>

        <ConfigurableDataTable<Occupation>
          tableName="occupation-list"
          data={occupations}
          loading={isLoading || tableConfig.loading}
          onAction={handleAction}
          pagination={{
            page: params.page ?? 1, pageSize: params.pageSize ?? 25, total: totalItems,
            onPageChange: handlePageChange, onPageSizeChange: handlePageSizeChange,
          }}
          sortBy={params.sortBy}
          sortOrder={params.sortOrder}
          onSortChange={handleSortChange}
          filters={filters}
          onFilterChange={handleFilterChange}
          externalConfig={tableConfig.config ? {
            config: tableConfig.config, visibleColumns,
            getNestedValue: tableConfig.getNestedValue,
            resolveConditionalValue: tableConfig.resolveConditionalValue,
          } : undefined}
        />

        <Modal
          isOpen={modalOpen}
          onClose={closeModal}
          title={editingOccupation ? `Modifica: ${editingOccupation.name}` : 'Nuova Occupazione'}
          size="large"
          footer={
            <div className={styles.modalFooter}>
              <button className={styles.cancelBtn} onClick={closeModal}>Annulla</button>
              <button
                className={styles.submitBtn}
                onClick={handleSubmit}
                disabled={isSaving || !formData.name.trim() || !formData.description.trim()}
              >
                {isSaving ? 'Salvataggio...' : editingOccupation ? 'Salva Modifiche' : 'Crea Occupazione'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleSubmit} className={styles.modalForm}>
            <TabbedForm
              tabs={[
                { key: 'base', label: 'Base', content: (
                  <>
            <div className={styles.formRow}>
              <FormField label="Nome" name="name" required value={formData.name}
                onChange={(e: any) => handleChange('name', e.target.value)}
                placeholder="es. Detective Privato" />
              <FormField label="Categoria" name="category" type="select" required
                value={formData.category}
                onChange={(e: any) => handleChange('category', e.target.value)}
                options={CATEGORY_OPTIONS} />
            </div>

            <RichDescriptionField label="Descrizione" required maxChars={2000} imagesSupported={false}
              description={formData.description}
              descriptionHtml={formData.descriptionHtml}
              onChange={({ description, descriptionHtml }) => setFormData(prev => ({ ...prev, description, descriptionHtml }))} />

            <div className={styles.formRow}>
              <FormField label="Contatti" name="contacts" required value={formData.contacts}
                onChange={(e: any) => handleChange('contacts', e.target.value)}
                placeholder="es. Polizia, Informatori" />
              <FormField label="Guadagni" name="earnings" required value={formData.earnings}
                onChange={(e: any) => handleChange('earnings', e.target.value)}
                placeholder="es. Medio" />
            </div>
            <FormField label="Attiva" name="isActive" type="checkbox"
              checked={formData.isActive ?? true}
              onChange={(e: any) => handleChange('isActive', e.target.checked)} />
                  </>
                ) },
                { key: 'skills', label: 'Skill base', content: (
                  <>
            {/* Required Skill Slots */}
            <div className={styles.skillSection}>
              <div className={styles.skillSectionHeader}>
                <span className={styles.fieldLabel}>Skill Richieste (Slot)</span>
                <button type="button" className={styles.addBtn} onClick={addSlot}>+ Aggiungi Slot</button>
              </div>
              {formData.requiredSkillSlots.length === 0 && (
                <p className={styles.emptyHint}>Nessuno slot definito</p>
              )}
              {formData.requiredSkillSlots.map((slot, slotIdx) => (
                <div key={slotIdx} className={styles.slotRow}>
                  <span className={styles.slotLabel}>Slot {slotIdx + 1}:</span>
                  <div className={styles.slotOptions}>
                    <select
                      value={slot.group}
                      onChange={e => setSlotGroup(slotIdx, e.target.value as SkillGroup | '')}
                      className={styles.skillSelect}
                      aria-label={`Tipo dello slot ${slotIdx + 1}`}
                    >
                      {SLOT_TYPES.map(t => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                    {slot.options.map((optId, optIdx) => (
                      <div key={optIdx} className={styles.slotOption}>
                        {optIdx > 0 && <span className={styles.orLabel}>oppure</span>}
                        <select
                          value={optId}
                          onChange={e => setSlotOption(slotIdx, optIdx, e.target.value)}
                          className={styles.skillSelect}
                        >
                          <option value="">-- Seleziona Skill --</option>
                          {allSkills.map(s => (
                            <option key={s._id} value={s._id}>{s.name}</option>
                          ))}
                        </select>
                        <button type="button" className={styles.removeBtn}
                          onClick={() => removeSlotOption(slotIdx, optIdx)} title="Rimuovi opzione">×</button>
                      </div>
                    ))}
                    {!slot.group && (
                      <button type="button" className={styles.addAltBtn}
                        onClick={() => addSlotOption(slotIdx)} title="Aggiungi alternativa">+ alt</button>
                    )}
                  </div>
                  <button type="button" className={styles.removeSlotBtn}
                    onClick={() => removeSlot(slotIdx)} title="Rimuovi slot">✕</button>
                </div>
              ))}
            </div>
                  </>
                ) },
                { key: 'bonus', label: 'Skill bonus', content: (
                  <>
            {/* Bonus Skills */}
            <div className={styles.skillSection}>
              <div className={styles.skillSectionHeader}>
                <span className={styles.fieldLabel}>Skill Bonus</span>
                <button type="button" className={styles.addBtn} onClick={addBonusSkill}>+ Aggiungi Bonus</button>
              </div>
              {formData.bonusSkills.length === 0 && (
                <p className={styles.emptyHint}>Nessuna skill bonus definita</p>
              )}
              {formData.bonusSkills.map((bs, idx) => (
                <div key={idx} className={styles.bonusRow}>
                  <select
                    value={bs.skillId}
                    onChange={e => setBonusSkillField(idx, 'skillId', e.target.value)}
                    className={styles.skillSelect}
                  >
                    <option value="">-- Seleziona Skill --</option>
                    {allSkills.map(s => (
                      <option key={s._id} value={s._id}>{s.name}</option>
                    ))}
                  </select>
                  <label htmlFor="occupation-list-bonus" className={styles.bonusLabel}>Bonus:</label>
                  <input id="occupation-list-bonus"
                    type="number"
                    min={0}
                    max={100}
                    value={bs.bonusValue}
                    onChange={e => setBonusSkillField(idx, 'bonusValue', Number.parseInt(e.target.value) || 0)}
                    className={styles.bonusInput}
                  />
                  <button type="button" className={styles.removeBtn}
                    onClick={() => removeBonusSkill(idx)} title="Rimuovi">×</button>
                </div>
              ))}
            </div>
                  </>
                ) },
                { key: 'image', label: 'Immagine', content: (
                  <>
            <div className={styles.imageSection}>
              {editingOccupation ? (
                <ImageUploader
                  value={isUploadedOccupationImage(formData.image) ? (formData.image as string) : ''}
                  onChange={(url) => handleChange('image', url)}
                  entityType="occupations"
                  entityId={editingOccupation._id}
                  fallbackUrl={isUploadedOccupationImage(formData.image) ? '' : occupationImageSrc(formData.image)}
                  fallbackLabel="Immagine predefinita del gioco"
                />
              ) : (
                <p className={styles.imageHelpText}>
                  Salva l&apos;occupazione per caricare un&apos;immagine.
                </p>
              )}
            </div>
                  </>
                ) },
              ]}
            />
          </form>
        </Modal>
        {ConfirmDialogComponent}
      </div>
    </ManagementLayout>
  );
}
