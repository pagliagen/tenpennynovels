/**
 * LocationFormTabs - i quattro tab del form di una location (Base, Impostazioni, Posizioni, Immagine),
 * uguali in creazione e in modifica. `base` e `image` cambiano (nella modifica ci sono metadati, id e
 * generazione dell'immagine) e li passa il modale; Impostazioni e Posizioni sono identiche.
 */
import React from 'react';
import { TabbedForm } from '@/components/shared/TabbedForm';
import { PositionsEditor } from '@/components/locations/PositionsEditor';
import { LocationSettingsFields } from '@/components/locations/LocationSettingsFields';
import type { LocationPosition, LocationSettings } from '@/types/api/Location';

interface LocationFormTabsProps {
  base: React.ReactNode;
  image: React.ReactNode;
  settings: Partial<LocationSettings> | undefined;
  maxOccupants: number | undefined;
  positions: LocationPosition[] | undefined;
  /** Solo in modifica: abilita le immagini nel testo delle posizioni. */
  locationId?: string;
  onSettingChange: (setting: keyof LocationSettings, value: boolean) => void;
  onMaxOccupantsChange: (value: number | undefined) => void;
  onPositionsChange: (positions: LocationPosition[]) => void;
}

export function LocationFormTabs({
  base, image, settings, maxOccupants, positions, locationId,
  onSettingChange, onMaxOccupantsChange, onPositionsChange
}: LocationFormTabsProps): React.ReactElement {
  return (
    <TabbedForm
      tabs={[
        { key: 'base', label: 'Base', content: base },
        {
          key: 'settings',
          label: 'Impostazioni',
          content: (
            <LocationSettingsFields
              settings={settings}
              maxOccupants={maxOccupants}
              onSettingChange={onSettingChange}
              onMaxOccupantsChange={onMaxOccupantsChange}
            />
          )
        },
        {
          key: 'positions',
          label: 'Posizioni',
          content: <PositionsEditor positions={positions || []} onChange={onPositionsChange} locationId={locationId} />
        },
        { key: 'image', label: 'Immagine', content: image }
      ]}
    />
  );
}
