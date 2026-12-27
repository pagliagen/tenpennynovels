/**
 * LocationSettingsFields - interruttori della location (visibile, chat, shop, privata)
 * e numero massimo di occupanti: la parte identica dei modali di creazione e modifica.
 */

import React from 'react';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import type { LocationSettings } from '@/types/api/Location';
import styles from '@/styles/components/CreateLocationModal.module.scss';

const SWITCHES: { key: keyof LocationSettings; label: string; fallback: boolean }[] = [
  { key: 'visible', label: 'Visibile nella navigazione', fallback: true },
  { key: 'chat', label: 'Chat abilitata', fallback: true },
  { key: 'shop', label: 'Shop abilitato', fallback: false },
  { key: 'private', label: 'Accesso privato', fallback: false }
];

interface LocationSettingsFieldsProps {
  settings: Partial<LocationSettings> | undefined;
  maxOccupants: number | undefined;
  onSettingChange: (setting: keyof LocationSettings, value: boolean) => void;
  onMaxOccupantsChange: (value: number | undefined) => void;
}

export function LocationSettingsFields({
  settings,
  maxOccupants,
  onSettingChange,
  onMaxOccupantsChange
}: LocationSettingsFieldsProps): React.ReactElement {
  return (
    <>
      <div className={styles.section}>
        <h3>Impostazioni</h3>
        <div className={styles.settingsGrid}>
          {SWITCHES.map(({ key, label, fallback }) => (
            <FormField
              key={key}
              label={label}
              name={key}
              type="checkbox"
              checked={settings?.[key] ?? fallback}
              onChange={(e: FormFieldChangeEvent) => onSettingChange(key, e.target.checked)}
            />
          ))}
        </div>
      </div>

      <div className={styles.row}>
        <FormField
          label="Max Occupanti"
          name="maxOccupants"
          type="number"
          value={maxOccupants || ''}
          onChange={(e: FormFieldChangeEvent) => onMaxOccupantsChange(e.target.value ? Number.parseInt(e.target.value) : undefined)}
          placeholder="es. 20"
          min={1}
          max={100}
        />
      </div>
    </>
  );
}
