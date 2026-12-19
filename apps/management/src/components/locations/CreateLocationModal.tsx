/**
 * CreateLocationModal - Modale per la creazione di una nuova location
 *
 * Form con campi: nome, descrizione, livello, distretto, parent, settings, immagine
 */

import React, { useState } from 'react';
import { Modal } from '@/components/shared/Modal';
import { TabbedForm } from '@/components/shared/TabbedForm';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import { ImageUploader } from '@/components/shared/ImageUploader';
import { PositionsEditor } from '@/components/locations/PositionsEditor';
import { LocationSettingsFields } from '@/components/locations/LocationSettingsFields';
import { useCreateLocation, useLocations } from '@/hooks/api/useLocations';
import { RichDescriptionField } from '@/components/locations/RichDescriptionField';
import { LocationParentFields } from '@/components/locations/LocationParentFields';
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
    parentLocation: preselectedParentId || null,
    imageUrl: '',
    positions: [],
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

    const data: CreateLocationData = { ...formData, parentLocation: formData.locationLevel === 'root' ? null : formData.parentLocation };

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
            disabled={createLocation.isPending || !formData.name.trim() || !formData.description.trim()}
          >
            {createLocation.isPending ? 'Creazione...' : 'Crea Location'}
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className={styles.form}>
        <TabbedForm
          tabs={[
            { key: 'base', label: 'Base', content: (
              <>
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

        <RichDescriptionField
          label="Descrizione"
          required
          description={formData.description}
          descriptionHtml={formData.descriptionHtml}
          maxChars={4000}
          onChange={({ description, descriptionHtml }) => setFormData((prev) => ({ ...prev, description, descriptionHtml }))}
        />

        <LocationParentFields
          level={formData.locationLevel || 'location'}
          locations={allLocations}
          parentLocation={formData.parentLocation}
          onChange={(parent) => handleChange('parentLocation', parent)}
        />
              </>
            ) },
            { key: 'settings', label: 'Impostazioni', content: (
              <>
        <LocationSettingsFields
          settings={formData.settings}
          maxOccupants={formData.maxOccupants}
          onSettingChange={handleSettingChange}
          onMaxOccupantsChange={(value) => handleChange('maxOccupants', value)}
        />
              </>
            ) },
            { key: 'positions', label: 'Posizioni', content: (
              <>
        <div className={styles.section}>
          <PositionsEditor
            positions={formData.positions || []}
            onChange={(positions) => handleChange('positions', positions)}
          />
        </div>
              </>
            ) },
            { key: 'image', label: 'Immagine', content: (
              <>
        <div className={styles.section}>
          <ImageUploader
            value={formData.imageUrl || ''}
            onChange={(url) => handleChange('imageUrl', url)}
            entityType="locations"
            helpText="Salva la location per abilitare l'upload delle immagini"
          />
        </div>
              </>
            ) },
          ]}
        />
      </form>
    </Modal>
  );
}
