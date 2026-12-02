/**
 * Moduli di modifica del master: occupano la pagina del fascicolo, come nel
 * mockup. Si inviano solo i campi cambiati, così non si riscrive ciò che nel
 * frattempo ha toccato qualcun altro; un campo svuotato viene cancellato.
 */
'use client';

import { useState, type FormEvent } from 'react';

import type { InventoryItemView } from '@/hooks/useCharacterInventoryActions';
import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import { useSheetEdit, type SheetWrite } from '@/hooks/useSheetEdit';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { Button, ErrorNote, sheetName } from './pages/ui';

type Character = CharacterSheetData['character'];

interface Field {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'textarea';
  value: string | number | undefined | null;
  min?: number;
  max?: number;
  maxLength?: number;
  required?: boolean;
}

function SheetForm({ characterId, title, note, fields, toWrite, onDone }: {
  characterId: string;
  title: string;
  note?: string;
  fields: Field[];
  toWrite: (changed: Record<string, string>, all: Record<string, string>) => SheetWrite;
  onDone: () => void;
}): JSX.Element {
  const save = useSheetEdit(characterId);
  // I valori di partenza si fissano all'apertura: una rilettura non li sposta sotto le dita
  const [initial] = useState(() => Object.fromEntries(fields.map((f) => [f.name, String(f.value ?? '')])));
  const [values, setValues] = useState(initial);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const changed = Object.fromEntries(Object.entries(values).filter(([name, value]) => value !== initial[name]));
    if (Object.keys(changed).length === 0) onDone();
    else save.mutate(toWrite(changed, values), { onSuccess: onDone });
  };

  return (
    <form className={styles.page} onSubmit={submit}>
      <h2 className={styles.formTitle}>{title}</h2>
      {note && <p className={styles.meta}>{note}</p>}
      {fields.map(({ name, label, type = 'text', value: _value, ...limits }, index) => {
        const props = {
          ...limits,
          value: values[name] ?? '',
          autoFocus: index === 0,
          onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value }))
        };
        return (
          <label key={name} className={styles.field}>
            <span>{label}</span>
            {type === 'textarea' ? (
              <textarea rows={4} {...props} />
            ) : (
              <input type={type} className={type === 'number' ? styles.short : undefined} {...props} />
            )}
          </label>
        );
      })}
      <ErrorNote error={save.error} />
      <div className={styles.formActions}>
        <Button quiet onClick={onDone}>Annulla</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Salvataggio…' : 'Salva'}</Button>
      </div>
    </form>
  );
}

const patch = (path: string) => (body: Record<string, unknown>): SheetWrite => ({ method: 'patch', path, body });

interface FormProps {
  character: Character;
  onDone: () => void;
}

export function AnagraphicForm({ character: c, onDone }: FormProps): JSX.Element {
  return (
    <SheetForm
      characterId={c._id}
      title="Modifica anagrafica"
      onDone={onDone}
      toWrite={patch('sheet/anagraphic')}
      fields={[
        { name: 'firstName', label: 'Nome', value: c.firstName, maxLength: 50, required: !!c.firstName },
        { name: 'surname', label: 'Cognome', value: c.surname, maxLength: 50 },
        { name: 'apparentAge', label: 'Età apparente', type: 'number', value: c.apparentAge, min: 0, max: 150 },
        { name: 'currentOccupation', label: 'Occupazione attuale', value: c.currentOccupation, maxLength: 100 },
        { name: 'height', label: 'Altezza', value: c.height, maxLength: 20 },
        { name: 'weight', label: 'Peso', value: c.weight, maxLength: 20 },
        { name: 'eyeColor', label: 'Occhi', value: c.eyeColor, maxLength: 50 },
        { name: 'hairColor', label: 'Capelli', value: c.hairColor, maxLength: 50 },
        { name: 'visibleMarks', label: 'Segni particolari', type: 'textarea', value: c.visibleMarks, maxLength: 500 }
      ]}
    />
  );
}

const BACKGROUND_FIELDS: Array<[key: string, label: string]> = [
  ['briefHistory', 'Storia in breve'],
  ['significantEvents', 'Fatti salienti'],
  ['importantRelationships', 'Relazioni importanti'],
  ['personality', 'Personalità'],
  ['ideology', 'Ideologia e credo'],
  ['significantPlaces', 'Luoghi significativi'],
  ['goalsAndMotivations', 'Obiettivi e motivazioni'],
  ['fearsAndPhobias', 'Paure e fobie'],
  ['secrets', 'Segreti']
];

export function PrivateForm({ character: c, onDone }: FormProps): JSX.Element {
  return (
    <SheetForm
      characterId={c._id}
      title="Modifica BG privato"
      onDone={onDone}
      toWrite={(changed) => {
        const body: Record<string, unknown> = {};
        const background: Record<string, string> = {};
        for (const [name, value] of Object.entries(changed)) {
          if (name.startsWith('background.')) background[name.slice('background.'.length)] = value;
          else body[name] = value;
        }
        return patch('sheet/private')(Object.keys(background).length ? { ...body, background } : body);
      }}
      fields={[
        { name: 'age', label: 'Età reale', type: 'number', value: c.age, min: 0, max: 150 },
        { name: 'birthDate', label: 'Data di nascita (gg/mm/aaaa)', value: c.birthDate, maxLength: 10 },
        { name: 'birthPlace', label: 'Luogo di nascita', value: c.birthPlace, maxLength: 50 },
        { name: 'maritalStatus', label: 'Stato civile', value: c.maritalStatus, maxLength: 50 },
        { name: 'educationTitle', label: 'Titolo di studio', value: c.educationTitle, maxLength: 100 },
        { name: 'criminalRecord', label: 'Precedenti penali', type: 'textarea', value: c.criminalRecord, maxLength: 500 },
        { name: 'pathologies', label: 'Patologie', type: 'textarea', value: c.pathologies, maxLength: 500 },
        { name: 'hiddenMarks', label: 'Segni non visibili', type: 'textarea', value: c.hiddenMarks, maxLength: 500 },
        ...BACKGROUND_FIELDS.map(([key, label]): Field => ({
          name: `background.${key}`,
          label,
          type: 'textarea',
          value: c.background?.[key],
          maxLength: 5000
        })),
        { name: 'privateDescription', label: 'Biografia privata', type: 'textarea', value: c.privateDescription, maxLength: 5000 }
      ]}
    />
  );
}

const STAT_FIELDS: Array<[key: string, label: string]> = [
  ['strength', 'Forza'],
  ['constitution', 'Costituzione'],
  ['size', 'Taglia'],
  ['intelligence', 'Intelligenza'],
  ['dexterity', 'Destrezza'],
  ['power', 'Potere'],
  ['appearance', 'Carisma'],
  ['education', 'Educazione']
];

export function StatsForm({ character: c, onDone }: FormProps): JSX.Element {
  const maxHP = c.maxHP ?? c.derived?.hitPoints;
  return (
    <SheetForm
      characterId={c._id}
      title="Statistiche e valori secondari"
      note="Cambiando le statistiche, PV massimi e BD si ricalcolano (un BD scritto qui vince). La SAN non si ricalcola, e i valori di base delle skill non cambiano."
      onDone={onDone}
      toWrite={(changed) => {
        const stats = Object.fromEntries(
          STAT_FIELDS.filter(([key]) => changed[key] !== undefined).map(([key]) => [key, Number(changed[key])])
        );
        return patch('sheet/stats')({
          ...(Object.keys(stats).length ? { stats } : {}),
          ...(changed.currentHP !== undefined ? { currentHP: Number(changed.currentHP) } : {}),
          ...(changed.sanity !== undefined ? { sanity: Number(changed.sanity) } : {}),
          ...(changed.bonusDamage !== undefined ? { bonusDamage: changed.bonusDamage } : {})
        });
      }}
      fields={[
        ...STAT_FIELDS.map(([key, label]): Field => ({ name: key, label, type: 'number', value: c.stats?.[key as keyof NonNullable<Character['stats']>], min: 1, max: 99, required: true })),
        { name: 'currentHP', label: `PV attuali (massimo ${maxHP ?? '—'})`, type: 'number', value: c.currentHP ?? maxHP, min: -20, required: true },
        { name: 'sanity', label: 'SAN attuale', type: 'number', value: c.derived?.sanity, min: 0, max: 99, required: true },
        { name: 'bonusDamage', label: 'BD (da tabella)', value: c.derived?.bonusDamage, maxLength: 12, required: true }
      ]}
    />
  );
}

export function ExperienceForm({ character: c, onDone }: FormProps): JSX.Element {
  return (
    <SheetForm
      characterId={c._id}
      title="Esperienza e contatti"
      note={`Vale solo per ${sheetName(c)}. Svuotando un campo si torna al testo dell'occupazione scelta.`}
      onDone={onDone}
      toWrite={patch('sheet/experience')}
      fields={[
        { name: 'profession', label: 'Esperienza pregressa', value: c.occupation?.name, maxLength: 100 },
        { name: 'contacts', label: 'Tipologie di contatti', type: 'textarea', value: c.occupation?.contacts?.split('|').join(', '), maxLength: 1000 }
      ]}
    />
  );
}

export function SkillValueForm({ characterId, skill, onDone }: {
  characterId: string;
  skill: { _id: string; name: string; value: number };
  onDone: () => void;
}): JSX.Element {
  return (
    <SheetForm
      characterId={characterId}
      title={`Modifica ${skill.name}`}
      note="Non consuma e non restituisce PX."
      onDone={onDone}
      toWrite={(changed) => ({ method: 'put', path: `sheet/skills/${skill._id}`, body: { value: Number(changed.value) } })}
      fields={[{ name: 'value', label: 'Valore percentuale', type: 'number', value: skill.value, min: 0, max: 99, required: true }]}
    />
  );
}

export function ProgressionForm({ characterId, available, spent, onDone }: {
  characterId: string;
  available: number;
  spent: number;
  onDone: () => void;
}): JSX.Element {
  return (
    <SheetForm
      characterId={characterId}
      title="Modifica PX"
      onDone={onDone}
      toWrite={(_changed, all) => ({ method: 'put', path: 'sheet/progression', body: { available: Number(all.available), spent: Number(all.spent) } })}
      fields={[
        { name: 'available', label: 'PX disponibili', type: 'number', value: available, min: 0, max: 10000, required: true },
        { name: 'spent', label: 'PX spesi', type: 'number', value: spent, min: 0, max: 10000, required: true }
      ]}
    />
  );
}

export function ItemForm({ characterId, item, onDone }: { characterId: string; item: InventoryItemView; onDone: () => void }): JSX.Element {
  return (
    <SheetForm
      characterId={characterId}
      title="Modifica oggetto"
      note="Vale solo per questo esemplare. Svuotando nome o descrizione si torna a quelli del catalogo."
      onDone={onDone}
      toWrite={(changed) =>
        patch(`inventory/${item.inventoryItemId}`)({
          ...changed,
          ...(changed.quantity !== undefined ? { quantity: Number(changed.quantity) } : {})
        })
      }
      fields={[
        { name: 'name', label: 'Nome', value: item.name, maxLength: 100 },
        { name: 'description', label: 'Descrizione', type: 'textarea', value: item.description, maxLength: 1000 },
        { name: 'quantity', label: 'Quantità', type: 'number', value: item.quantity, min: 1, max: 9999, required: true }
      ]}
    />
  );
}
