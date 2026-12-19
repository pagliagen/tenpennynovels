/**
 * EditLocationModal - Modale per modificare una location esistente
 *
 * Carica i dati della location e permette di modificare tutti i campi.
 */

import React, { useState } from 'react';
import { Modal } from '@/components/shared/Modal';
import { TabbedForm } from '@/components/shared/TabbedForm';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import { ImageUploader } from '@/components/shared/ImageUploader';
import { staticLocationImageUrl } from '@/lib/utils/locationImage';
import { GenerateImageButton } from '@/components/shared/GenerateImageButton';
import { PositionsEditor } from '@/components/locations/PositionsEditor';
import { LocationSettingsFields } from '@/components/locations/LocationSettingsFields';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { useLocation, useUpdateLocation, useLocations } from '@/hooks/api/useLocations';
import { descendantIds } from '@/lib/locationHierarchy';
import { RichDescriptionField } from '@/components/locations/RichDescriptionField';
import { LocationParentFields } from '@/components/locations/LocationParentFields';
import { useNotificationStore } from '@/store/notificationStore';
import type { LocationLevel, LocationDetail, UpdateLocationData } from '@/types/api/Location';
import styles from '@/styles/components/CreateLocationModal.module.scss';

interface EditLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  locationId: string;
}

const LEVEL_OPTIONS = [
  { value: 'root', label: 'Root (Mondo/Regione)' },
  { value: 'district', label: 'Distretto' },
  { value: 'quartiere', label: 'Quartiere' },
  { value: 'location', label: 'Location (Luogo specifico, con chat)' },
];

function toFormData(location: LocationDetail): UpdateLocationData {
  return {
    name: location.name,
    description: location.description,
    descriptionHtml: location.descriptionHtml || '',
    locationLevel: location.locationLevel,
    parentLocation: location.parentLocation,
    imageUrl: location.imageUrl || '',
    maxOccupants: location.maxOccupants || undefined,
    positions: location.positions || [],
    settings: { ...location.settings }
  };
}

export function EditLocationModal({
  isOpen,
  onClose,
  locationId
}: EditLocationModalProps): React.ReactElement | null {
  const { data: location, isLoading, error } = useLocation(locationId);
  const updateLocation = useUpdateLocation();
  const addNotification = useNotificationStore(state => state.addNotification);
  const { data: locationsData } = useLocations({ showHidden: true });

  // Il form parte dai dati caricati. Si inizializza durante il render (non in un effect:
  // niente render a cascata) e si azzera da solo alla chiusura, perché la pagina smonta il modale.
  const [formState, setFormState] = useState<UpdateLocationData | null>(null);
  if (location && formState === null) {
    setFormState(toFormData(location));
  }
  const formData: UpdateLocationData = formState ?? {};
  const setFormData = (update: (prev: UpdateLocationData) => UpdateLocationData): void => {
    setFormState((prev) => update(prev ?? {}));
  };

  const handleChange = <K extends keyof UpdateLocationData>(field: K, value: UpdateLocationData[K]) => {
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

    const data: UpdateLocationData = { ...formData, parentLocation: formData.locationLevel === 'root' ? null : formData.parentLocation };

    try {
      await updateLocation.mutateAsync({ id: locationId, data });
      addNotification({ type: 'success', message: 'Location aggiornata con successo' });
      onClose();
    } catch (error) {
      addNotification({
        type: 'error',
        message: error instanceof Error ? error.message : 'Errore nell\'aggiornamento'
      });
    }
  };

  const allLocations = locationsData?.data?.locations || [];
  const excluded = descendantIds(locationId, allLocations);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={location ? `Modifica: ${location.name}` : 'Modifica Location'}
      size="large"
      footer={
        <div className={styles.footer}>
          <button className={styles.cancelBtn} onClick={onClose} type="button">
            Annulla
          </button>
          <button
            className={styles.submitBtn}
            onClick={handleSubmit}
            disabled={updateLocation.isPending || !formData.name?.trim() || !formData.description?.trim()}
          >
            {updateLocation.isPending ? 'Salvataggio...' : 'Salva Modifiche'}
          </button>
        </div>
      }
    >
      {isLoading ? (
        <div className={styles.loadingContainer}>
          <LoadingSpinner />
        </div>
      ) : error ? (
        <div className={styles.errorContainer}>
          <p>Errore nel caricamento: {error instanceof Error ? error.message : 'Errore sconosciuto'}</p>
        </div>
      ) : (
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
              value={formData.name || ''}
              onChange={(e: FormFieldChangeEvent) => handleChange('name', e.target.value)}
            />
            <FormField
              label="Livello"
              name="locationLevel"
              type="select"
              required
              value={formData.locationLevel || 'location'}
              onChange={(e: FormFieldChangeEvent) => handleChange('locationLevel', e.target.value as LocationLevel)}
              options={LEVEL_OPTIONS}
            />
          </div>

          <RichDescriptionField
            label="Descrizione"
            required
            locationId={locationId}
            description={formData.description || ''}
            descriptionHtml={formData.descriptionHtml}
            maxChars={4000}
            onChange={({ description, descriptionHtml }) => setFormData((prev) => ({ ...prev, description, descriptionHtml }))}
          />

          <LocationParentFields
            level={formData.locationLevel || 'location'}
            locations={allLocations}
            excludedIds={excluded}
            parentLocation={formData.parentLocation}
            onChange={(parent) => handleChange('parentLocation', parent)}
          />
          {location && (
            <div className={styles.meta}>
              <p>Slug: <strong>{location.slug}</strong></p>
              <p>Creato da: <strong>{location.management.createdBy}</strong></p>
              <p>Ultima modifica: <strong>{new Date(location.management.lastModified).toLocaleString('it-IT')}</strong> da <strong>{location.management.modifiedBy}</strong></p>
              {location.childCount > 0 && (
                <p>Sotto-location: <strong>{location.childCount}</strong></p>
              )}
            </div>
          )}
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
              locationId={locationId}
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
              fallbackUrl={staticLocationImageUrl(location?.image)}
              fallbackLabel={`Immagine predefinita del gioco (${location?.image ?? ''})`}
              entityType="locations"
              entityId={locationId}
            />
            <GenerateImageButton
              entityType="location"
              entityId={locationId}
              entityName={formData.name}
              onSuccess={(url) => handleChange('imageUrl', url)}
            />
          </div>
                </>
              ) },
            ]}
          />
        </form>
      )}
    </Modal>
  );
}
