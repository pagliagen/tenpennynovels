/**
 * Lettura di data/occupations.csv. Puro (niente DB), così si testa da solo.
 *
 * requiredSkills: un requisito per voce, separati da `|`
 *   - `Percezione`                    abilità fissa
 *   - `Pittura e Disegno/Scultura`    a scelta fra un elenco
 *   - `@accademiche`, `@arti_mestieri` a scelta in un sottogruppo (risolto a runtime dal backend)
 */
import { readFileSync } from 'fs';
import { parse } from 'csv-parse/sync';

export const SKILL_GROUPS = ['accademiche', 'arti_mestieri'];
export const REQUIRED_SLOTS = 6;

export interface OccupationRow {
  name: string;
  description: string;
  category: string;
  contacts: string;
  earnings: string;
  requiredSkills: string;
  bonusSkills: string;
  filename: string;
  // "prompt" esiste nel CSV (prompt AI per local-tools/imagegen) ma NON va a DB
}

export interface ParsedSlot {
  group?: string;
  skillNames: string[];
}

export interface ParsedOccupation {
  name: string;
  description: string;
  category: string;
  contacts: string;
  earnings: string;
  slots: ParsedSlot[];
  bonuses: Array<{ skillName: string; value: number }>;
  image: string | null;
}

const list = (value: string, separator: string) =>
  (value || '').split(separator).map((s) => s.trim()).filter(Boolean);

export function parseSlot(token: string): ParsedSlot {
  if (token.startsWith('@')) return { group: token.slice(1), skillNames: [] };
  return { skillNames: list(token, '/') };
}

export function parseOccupationRow(row: OccupationRow): ParsedOccupation {
  return {
    name: row.name,
    description: row.description,
    category: row.category,
    contacts: list(row.contacts, '|').join(', ') || 'Nessuno',
    earnings: row.earnings || 'Variabile',
    slots: list(row.requiredSkills, '|').map(parseSlot),
    bonuses: list(row.bonusSkills, '|').map((entry) => {
      const [skillName = '', value = ''] = entry.split(':');
      return { skillName: skillName.trim(), value: Number.parseInt(value, 10) };
    }),
    // getOccupationImage() in apps/game consuma questo campo come path completo
    image: row.filename ? `/artifacts/occupations/${row.filename}` : null,
  };
}

export function readOccupationCsv(path: string): ParsedOccupation[] {
  const records = parse(readFileSync(path, 'utf-8'), {
    columns: true,
    skip_empty_lines: true,
    delimiter: ';',
    trim: true,
    relax_quotes: true,
  }) as OccupationRow[];
  return records.filter((r) => r.name && r.description).map(parseOccupationRow);
}

/** Elenco dei problemi: se non è vuoto il seeder non deve scrivere nulla */
export function validateOccupations(occupations: ParsedOccupation[], skillNames: string[]): string[] {
  const known = new Set(skillNames.map((n) => n.toLowerCase()));
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const occ of occupations) {
    const fail = (message: string) => errors.push(`${occ.name}: ${message}`);
    if (seen.has(occ.name)) fail('nome duplicato');
    seen.add(occ.name);
    if (occ.slots.length !== REQUIRED_SLOTS) {
      fail(`${occ.slots.length} abilità richieste invece di ${REQUIRED_SLOTS}`);
    }

    const fixed = new Set<string>();
    for (const slot of occ.slots) {
      if (slot.group !== undefined) {
        if (!SKILL_GROUPS.includes(slot.group)) fail(`sottogruppo sconosciuto "@${slot.group}"`);
        continue;
      }
      for (const name of slot.skillNames) {
        if (!known.has(name.toLowerCase())) fail(`abilità richiesta sconosciuta "${name}"`);
      }
      const only = slot.skillNames.length === 1 ? slot.skillNames[0]?.toLowerCase() : undefined;
      if (only) {
        if (fixed.has(only)) fail(`abilità fissa ripetuta "${slot.skillNames[0]}"`);
        fixed.add(only);
      }
    }

    for (const bonus of occ.bonuses) {
      if (!known.has(bonus.skillName.toLowerCase())) fail(`abilità bonus sconosciuta "${bonus.skillName}"`);
      if (!Number.isFinite(bonus.value)) fail(`valore bonus mancante per "${bonus.skillName}"`);
    }
  }

  return errors;
}
