/**
 * EditLocationModal - Modale per modificare una location esistente
 *
 * Carica i dati della location e permette di modificare tutti i campi.
 */

import React, { useState } from 'react';
import { Modal } from '@/components/shared/Modal';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import { ImageUploader } from '@/components/shared/ImageUploader';
import { GenerateImageButton } from '@/components/shared/GenerateImageButton';
import { PositionsEditor } from '@/components/locations/PositionsEditor';
import { LocationTagsEditor } from '@/components/locations/LocationTagsEditor';
import { LocationDescriptiveFields, hasIncompleteCuriosity, withoutBlankCuriosities } from '@/components/locations/LocationDescriptiveFields';
import { LocationAiSuggest } from '@/components/locations/LocationAiSuggest';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { useLocation, useUpdateLocation, useLocations } from '@/hooks/api/useLocations';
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
    district: location.district,
    locationLevel: location.locationLevel,
    parentLocation: location.parentLocation,
    imageUrl: location.imageUrl || '',
    maxOccupants: location.maxOccupants || undefined,
    positions: location.positions || [],
    tags: location.tags || [],
    curiosities: location.curiosities || [],
    dangerLevel: location.dangerLevel || 'sicura',
    notice: location.notice || '',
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

    const data: UpdateLocationData = { ...formData, curiosities: withoutBlankCuriosities(formData.curiosities) };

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
  const parentOptions = allLocations
    .filter(l => l.locationLevel !== 'location' && l._id !== locationId)
    .map(l => ({ value: l._id, label: `${l.name} (${l.locationLevel})` }));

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
            disabled={updateLocation.isPending || !formData.name?.trim() || !formData.description?.trim() || hasIncompleteCuriosity(formData.curiosities)}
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

          <FormField
            label="Descrizione"
            name="description"
            type="textarea"
            required
            value={formData.description || ''}
            onChange={(e: FormFieldChangeEvent) => handleChange('description', e.target.value)}
          />
          <LocationAiSuggest kind="description" locationId={locationId} currentText={formData.description || ''} onApplyDescription={(text) => handleChange('description', text)} />

          <div className={styles.row}>
            <FormField
              label="Distretto"
              name="district"
              value={formData.district || ''}
              onChange={(e: FormFieldChangeEvent) => handleChange('district', e.target.value)}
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
              entityId={locationId}
            />
            <GenerateImageButton
              entityType="location"
              entityId={locationId}
              entityName={formData.name}
              onSuccess={(url) => handleChange('imageUrl', url)}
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
            <LocationAiSuggest kind="tags" locationId={locationId} currentText={formData.description || ''} onApplyTags={(tags) => handleChange('tags', tags)} />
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
              locationId={locationId}
              aiContext={{ name: formData.name || '', description: formData.description || '', tags: formData.tags || [] }}
            />
          </div>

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
        </form>
      )}
    </Modal>
  );
}
