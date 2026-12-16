/**
 * CreateLocationModal - Modale per la creazione di una nuova location
 *
 * Form con campi: nome, descrizione, livello, distretto, parent, settings, immagine
 */

import React, { useState } from 'react';
import { Modal } from '@/components/shared/Modal';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import { ImageUploader } from '@/components/shared/ImageUploader';
import { PositionsEditor } from '@/components/locations/PositionsEditor';
import { LocationDescriptiveFields, hasIncompleteCuriosity, withoutBlankCuriosities } from '@/components/locations/LocationDescriptiveFields';
import { LocationTagsEditor } from '@/components/locations/LocationTagsEditor';
import { useCreateLocation, useLocations } from '@/hooks/api/useLocations';
import { useNotificationStore } from '@/store/notificationStore';
import type { CreateLocationData, LocationLevel } from '@/types/api/Location';
import styles from '@/styles/components/CreateLocationModal.module.scss';

interface CreateLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedParentId?: string | null;
  preselectedLevel?: LocationLevel;
}

const LEVEL_OPTIONS = [
  { value: 'root', label: 'Root (Mondo/Regione)' },
  { value: 'district', label: 'Distretto' },
  { value: 'quartiere', label: 'Quartiere' },
  { value: 'location', label: 'Location (Luogo specifico, con chat)' },
];

export function CreateLocationModal({
  isOpen,
  onClose,
  preselectedParentId,
  preselectedLevel
}: CreateLocationModalProps): React.ReactElement | null {
  const createLocation = useCreateLocation();
  const addNotification = useNotificationStore(state => state.addNotification);
  const { data: locationsData } = useLocations({ showHidden: true });

  const [formData, setFormData] = useState<CreateLocationData>({
    name: '',
    description: '',
    locationLevel: preselectedLevel || 'location',
    district: '',
    parentLocation: preselectedParentId || null,
    imageUrl: '',
    positions: [],
    tags: [],
    curiosities: [],
    dangerLevel: 'sicura',
    notice: '',
    maxOccupants: undefined,
    settings: {
      visible: true,
      chat: true,
      shop: false,
      private: false
    }
  });


  const handleChange = <K extends keyof CreateLocationData>(field: K, value: CreateLocationData[K]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSettingChange = (setting: string, value: boolean) => {
    setFormData(prev => ({
      ...prev,
      settings: { ...prev.settings, [setting]: value }
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const data: CreateLocationData = { ...formData, curiosities: withoutBlankCuriosities(formData.curiosities) };

    try {
      await createLocation.mutateAsync(data);
      addNotification({ type: 'success', message: `Location "${data.name}" creata con successo` });
      onClose();
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nella creazione'
      });
    }
  };

  const allLocations = locationsData?.data?.locations || [];
  const parentOptions = allLocations
    .filter(l => l.locationLevel !== 'location')
    .map(l => ({ value: l._id, label: `${l.name} (${l.locationLevel})` }));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Crea Nuova Location"
      size="large"
      footer={
        <div className={styles.footer}>
          <button className={styles.cancelBtn} onClick={onClose} type="button">
            Annulla
          </button>
          <button
            className={styles.submitBtn}
            onClick={handleSubmit}
            disabled={createLocation.isPending || !formData.name.trim() || !formData.description.trim() || hasIncompleteCuriosity(formData.curiosities)}
          >
            {createLocation.isPending ? 'Creazione...' : 'Crea Location'}
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.row}>
          <FormField
            label="Nome"
            name="name"
            required
            value={formData.name}
            onChange={(e: FormFieldChangeEvent) => handleChange('name', e.target.value)}
            placeholder="es. Whitechapel Hospital"
          />
          <FormField
            label="Livello"
            name="locationLevel"
            type="select"
            required
            value={formData.locationLevel}
            onChange={(e: FormFieldChangeEvent) => handleChange('locationLevel', e.target.value as LocationLevel)}
            options={LEVEL_OPTIONS}
          />
        </div>

        <FormField
          label="Descrizione"
          name="description"
          type="textarea"
          required
          value={formData.description}
          onChange={(e: FormFieldChangeEvent) => handleChange('description', e.target.value)}
          placeholder="Descrizione della location..."
        />

        <div className={styles.row}>
          <FormField
            label="Distretto"
            name="district"
            value={formData.district}
            onChange={(e: FormFieldChangeEvent) => handleChange('district', e.target.value)}
            placeholder="es. Whitechapel"
            helpText="Opzionale per location di livello root"
          />
          <FormField
            label="Location Padre"
            name="parentLocation"
            type="select"
            value={formData.parentLocation || ''}
            onChange={(e: FormFieldChangeEvent) => handleChange('parentLocation', e.target.value || null)}
            options={[{ value: '', label: '-- Nessun padre (root) --' }, ...parentOptions]}
          />
        </div>

        <div className={styles.section}>
          <h3>Immagine</h3>
          <ImageUploader
            value={formData.imageUrl || ''}
            onChange={(url) => handleChange('imageUrl', url)}
            entityType="locations"
            helpText="Salva la location per abilitare l'upload delle immagini"
          />
        </div>

        <div className={styles.section}>
          <h3>Impostazioni</h3>
          <div className={styles.settingsGrid}>
            <FormField
              label="Visibile nella navigazione"
              name="visible"
              type="checkbox"
              checked={formData.settings?.visible ?? true}
              onChange={(e: FormFieldChangeEvent) => handleSettingChange('visible', e.target.checked)}
            />
            <FormField
              label="Chat abilitata"
              name="chat"
              type="checkbox"
              checked={formData.settings?.chat ?? true}
              onChange={(e: FormFieldChangeEvent) => handleSettingChange('chat', e.target.checked)}
            />
            <FormField
              label="Shop abilitato"
              name="shop"
              type="checkbox"
              checked={formData.settings?.shop ?? false}
              onChange={(e: FormFieldChangeEvent) => handleSettingChange('shop', e.target.checked)}
            />
            <FormField
              label="Accesso privato"
              name="private"
              type="checkbox"
              checked={formData.settings?.private ?? false}
              onChange={(e: FormFieldChangeEvent) => handleSettingChange('private', e.target.checked)}
            />
          </div>
        </div>

        <div className={styles.row}>
          <FormField
            label="Max Occupanti"
            name="maxOccupants"
            type="number"
            value={formData.maxOccupants || ''}
            onChange={(e: FormFieldChangeEvent) => handleChange('maxOccupants', e.target.value ? parseInt(e.target.value) : undefined)}
            placeholder="es. 20"
            min={1}
            max={100}
          />
        </div>

        <div className={styles.section}>
          <h3>Cosa c&apos;è qui (tag)</h3>
          <LocationTagsEditor
            value={formData.tags || []}
            onChange={(tags) => handleChange('tags', tags)}
          />
        </div>

        <LocationDescriptiveFields
          curiosities={formData.curiosities || []}
          dangerLevel={formData.dangerLevel || 'sicura'}
          notice={formData.notice || ''}
          onChange={(patch) => setFormData(prev => ({ ...prev, ...patch }))}
        />

        <div className={styles.section}>
          <h3>Posizioni</h3>
          <PositionsEditor
            positions={formData.positions || []}
            onChange={(positions) => handleChange('positions', positions)}
            aiContext={{ name: formData.name || '', description: formData.description || '', tags: formData.tags || [] }}
          />
        </div>
      </form>
    </Modal>
  );
}
