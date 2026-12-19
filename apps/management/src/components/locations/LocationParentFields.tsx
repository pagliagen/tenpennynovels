/**
 * LocationParentFields - scelta della posizione nella gerarchia, sempre con menu a tendina.
 *
 * Il padre è l'unica informazione salvata: distretto e quartiere si ricavano da lì.
 * - root: nessun padre
 * - distretto: nessun distretto né quartiere (il padre è la root)
 * - quartiere: solo il Distretto
 * - location: Distretto e Quartiere (il quartiere è facoltativo: alcune zone non lo hanno)
 * Nessun campo è obbligatorio di per sé: il backend rifiuta solo combinazioni incoerenti.
 */

import React from 'react';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import type { LocationLevel } from '@/types/api/Location';
import styles from '@/styles/components/CreateLocationModal.module.scss';

export interface HierarchyNode {
  _id: string;
  name: string;
  locationLevel: LocationLevel;
  parentLocation?: string | null;
}

interface Props {
  level: LocationLevel;
  locations: HierarchyNode[];
  /** Id della location in modifica e dei suoi discendenti: non si possono scegliere come padre. */
  excludedIds?: Set<string>;
  parentLocation: string | null | undefined;
  onChange: (parentLocation: string | null) => void;
}

const NONE = '';

export function LocationParentFields({ level, locations, excludedIds, parentLocation, onChange }: Props): React.ReactElement | null {
  const usable = locations.filter((l) => !excludedIds?.has(l._id));
  const byId = new Map(locations.map((l) => [l._id, l]));
  const options = (items: HierarchyNode[], none: string) => [{ value: NONE, label: none }, ...items.map((l) => ({ value: l._id, label: l.name }))];

  if (level === 'root') return null;

  if (level === 'district') {
    return (
      <div className={styles.row}>
        <FormField
          label="Root"
          name="parentLocation"
          type="select"
          value={parentLocation || NONE}
          onChange={(e: FormFieldChangeEvent) => onChange(e.target.value || null)}
          options={options(usable.filter((l) => l.locationLevel === 'root'), '— Seleziona —')}
        />
      </div>
    );
  }

  const parent = parentLocation ? byId.get(parentLocation) : undefined;
  const quartiere = parent?.locationLevel === 'quartiere' ? parent : undefined;
  const district = quartiere ? (quartiere.parentLocation ? byId.get(quartiere.parentLocation) : undefined) : parent?.locationLevel === 'district' ? parent : undefined;
  const districts = usable.filter((l) => l.locationLevel === 'district');
  const quartieri = district ? usable.filter((l) => l.locationLevel === 'quartiere' && l.parentLocation === district._id) : [];

  return (
    <div className={styles.row}>
      <FormField
        label="Distretto"
        name="districtPicker"
        type="select"
        value={district?._id || NONE}
        onChange={(e: FormFieldChangeEvent) => onChange(e.target.value || null)}
        options={options(districts, '— Seleziona —')}
      />
      {level === 'location' && (
        <FormField
          label="Quartiere"
          name="quartierePicker"
          type="select"
          value={quartiere?._id || NONE}
          disabled={!district}
          onChange={(e: FormFieldChangeEvent) => onChange(e.target.value || district?._id || null)}
          options={options(quartieri, district ? '— Nessuno (direttamente nel distretto) —' : '— Scegli prima il distretto —')}
        />
      )}
    </div>
  );
}
