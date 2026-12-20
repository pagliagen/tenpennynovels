/**
 * LocationParentFields - «Si trova in»: la scelta del padre nella gerarchia, sempre con menu a tendina.
 *
 * Il padre è l'unica informazione salvata: distretto e quartiere si ricavano da lì. Il gruppo ha sempre lo
 * stesso titolo («Si trova in») e i menu si chiamano come il livello che si sceglie, non come quello che si crea:
 * - root: nessun padre
 * - distretto: menu «Root»
 * - quartiere: menu «Distretto»
 * - location: «Distretto» e «Quartiere (facoltativo)», perché alcune zone non hanno il quartiere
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

const HELP: Record<Exclude<LocationLevel, 'root'>, string> = {
  district: 'Scegli la root che contiene questo distretto.',
  quartiere: 'Scegli il distretto che contiene questo quartiere.',
  location: 'Scegli il distretto e, se serve, il quartiere. Senza quartiere la location sta direttamente nel distretto.',
};

/** Catena dei contenitori, dal più alto al più vicino: «Londra › Westminster». */
function pathOf(parentId: string | null | undefined, byId: Map<string, HierarchyNode>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let current = parentId ? byId.get(parentId) : undefined;
  while (current && !seen.has(current._id)) {
    seen.add(current._id);
    names.unshift(current.name);
    current = current.parentLocation ? byId.get(current.parentLocation) : undefined;
  }
  return names;
}

function ParentGroup({ level, path, children }: { level: Exclude<LocationLevel, 'root'>; path: string[]; children: React.ReactNode }): React.ReactElement {
  return (
    <fieldset className={styles.parentGroup} aria-describedby="parent-help">
      <legend className={styles.parentLegend}>Si trova in</legend>
      <p id="parent-help" className={styles.parentHelp}>{HELP[level]}</p>
      {children}
      {path.length > 0 && <p className={styles.parentPath}>Percorso: {path.join(' › ')}</p>}
    </fieldset>
  );
}

export function LocationParentFields({ level, locations, excludedIds, parentLocation, onChange }: Props): React.ReactElement | null {
  const usable = locations.filter((l) => !excludedIds?.has(l._id));
  const byId = new Map(locations.map((l) => [l._id, l]));
  const options = (items: HierarchyNode[], none: string) => [{ value: NONE, label: none }, ...items.map((l) => ({ value: l._id, label: l.name }))];

  if (level === 'root') return null;

  if (level === 'district') {
    return (
      <ParentGroup level="district" path={pathOf(parentLocation, byId)}>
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
      </ParentGroup>
    );
  }

  const parent = parentLocation ? byId.get(parentLocation) : undefined;
  const quartiere = parent?.locationLevel === 'quartiere' ? parent : undefined;
  const district = quartiere ? (quartiere.parentLocation ? byId.get(quartiere.parentLocation) : undefined) : parent?.locationLevel === 'district' ? parent : undefined;
  const districts = usable.filter((l) => l.locationLevel === 'district');
  const quartieri = district ? usable.filter((l) => l.locationLevel === 'quartiere' && l.parentLocation === district._id) : [];

  return (
    <ParentGroup level={level} path={pathOf(parentLocation, byId)}>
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
          label="Quartiere (facoltativo)"
          name="quartierePicker"
          type="select"
          value={quartiere?._id || NONE}
          disabled={!district}
          onChange={(e: FormFieldChangeEvent) => onChange(e.target.value || district?._id || null)}
          options={options(quartieri, district ? '— Nessuno (direttamente nel distretto) —' : '— Scegli prima il distretto —')}
        />
      )}
    </div>
    </ParentGroup>
  );
}
