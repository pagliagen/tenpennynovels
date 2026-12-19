import type { AGE_BANDS } from '../config';
import type { Appearance } from './types';

export type AgeBand = (typeof AGE_BANDS)[number];

export function ageBandOf(apparentAge: number | undefined): AgeBand | undefined {
  if (apparentAge === undefined) return undefined;
  if (apparentAge < 16) return 'child';
  if (apparentAge < 30) return 'young';
  if (apparentAge < 50) return 'adult';
  if (apparentAge < 65) return 'mature';
  return 'old';
}

/** "Una ventina d'anni", non "22": il bot stima a occhio, come una persona. */
export function ageImpression(age: number, who: string): string {
  if (age < 13) return `A occhio è ${who === 'una donna' ? 'una bambina' : 'un bambino'}.`;
  if (age < 18) return `A occhio è ${who === 'una donna' ? 'una ragazzina' : 'un ragazzino'}.`;
  if (age >= 77) return `A occhio è ${who} molto anziano/a.`.replace('anziano/a', who === 'una donna' ? 'anziana' : 'anziano');
  const decades = [[27, 'una ventina'], [37, 'una trentina'], [47, 'una quarantina'], [57, 'una cinquantina'], [67, 'una sessantina']] as const;
  const found = decades.find(([limit]) => age < limit);
  return `A occhio è ${who} di ${found ? found[1] : 'una settantina'} d'anni.`;
}

/** «Neri» → «neri»: nella scheda i colori sono scritti con l'iniziale maiuscola. */
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** «178» (centimetri, come nella scheda) → «1,78 m»; un testo libero («alto e magro») resta com'è. */
export function heightText(height: string): string {
  const cm = /^\s*(\d{2,3})\s*(cm)?\s*$/i.exec(height);
  if (!cm) return height;
  const n = Number(cm[1]);
  return n >= 100 && n <= 250 ? `${(n / 100).toFixed(2).replace('.', ',')} m` : height;
}

/** Cosa il bot vede della persona che ha davanti: solo campi pubblici della scheda. */
export function describeAppearance(a: Appearance | null): string[] {
  if (!a) return [];
  const lines: string[] = [];
  const who = a.gender === 'male' ? 'un uomo' : a.gender === 'female' ? 'una donna' : 'una persona';
  if (a.apparentAge !== undefined) {
    lines.push(ageImpression(a.apparentAge, who));
  } else if (a.gender) {
    lines.push(`Hai davanti ${who}.`);
  }
  const looks = [a.height && `alt${a.gender === 'female' ? 'a' : 'o'} ${heightText(a.height)}`, a.hairColor && `capelli ${lower(a.hairColor)}`, a.eyeColor && `occhi ${lower(a.eyeColor)}`].filter(Boolean);
  if (looks.length > 0) lines.push(`Noti: ${looks.join(', ')}.`);
  if (a.physicalDescription) lines.push(`Aspetto: ${a.physicalDescription}`);
  // Se chi ha scritto la scheda ha messo lo stesso testo nei due campi, dirlo due volte spreca prompt e lo fa ripetere al modello.
  if (a.publicDescription && a.publicDescription.trim() !== (a.physicalDescription ?? '').trim()) lines.push(`Si sa in giro: ${a.publicDescription}`);
  if (a.visibleMarks) lines.push(`Segni visibili: ${a.visibleMarks}`);
  return lines;
}
