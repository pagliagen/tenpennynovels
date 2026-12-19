import type { LocationTagOption } from '../bot/knowledge';

/**
 * Il registro CHIUSO dei tag dei luoghi: il modello può scegliere solo fra questi, mai inventarne. `hint` dice cosa
 * significa, in parole di chi cerca il luogo (finisce nel prompt dell'analisi). I luoghi copiati portano i loro tag:
 * quelli fuori da questo elenco sono ignorati.
 */
export const PLACE_TAGS = {
  alloggio: { label: 'Alloggio', hint: 'dove dormire: locande con camere, affittacamere, alberghi, pensioni' },
  taverna: { label: 'Taverna / pub', hint: 'dove bere e stare in compagnia: taverne, pub, birrerie' },
  ristorazione: { label: 'Ristorazione', hint: 'dove mangiare: trattorie, caffè, mense, venditori di cibo' },
  mercato: { label: 'Mercato', hint: 'mercati, bancarelle, dove comprare merce varia' },
  negozio: { label: 'Negozi', hint: 'botteghe, negozi, dove comprare qualcosa di specifico' },
  chiesa: { label: 'Luogo di culto', hint: 'chiese, cattedrali, abbazie, dove pregare o parlare con un religioso' },
  parco: { label: 'Parco / verde', hint: "parchi, giardini, laghi, dove passeggiare all'aperto" },
  teatro: { label: 'Teatro / spettacolo', hint: 'teatri, opera, spettacoli' },
  museo: { label: 'Cultura / museo', hint: 'musei, biblioteche, luoghi di studio e cultura' },
  banca: { label: 'Banca / finanza', hint: 'banche, borsa, dove cambiare o depositare denaro' },
  istituzione: { label: 'Istituzione', hint: 'governo, tribunali, municipio, uffici pubblici' },
  polizia: { label: 'Polizia', hint: 'polizia, Scotland Yard, dove denunciare o cercare un agente' },
  ospedale: { label: 'Medico / ospedale', hint: 'medici, ospedali, dove farsi curare' },
  trasporti: { label: 'Trasporti', hint: 'stazioni, ponti, traghetti, dove prendere un treno o attraversare il fiume' },
  porto: { label: 'Porto / moli', hint: 'moli, docks, magazzini, navi e lavoro sul fiume' },
  club: { label: 'Club / salotto', hint: 'club privati, salotti, luoghi per gentiluomini' },
  residenza: { label: 'Residenza', hint: 'quartieri residenziali, case e palazzi in cui si abita' },
  strada: { label: 'Strada / piazza', hint: 'vie, piazze e luoghi di passaggio' },
} as const;

export type PlaceTag = keyof typeof PLACE_TAGS;
export const PLACE_TAG_LIST = Object.keys(PLACE_TAGS) as PlaceTag[];

export function placeTagOptions(): LocationTagOption[] {
  return PLACE_TAG_LIST.map((tag) => ({ tag, ...PLACE_TAGS[tag] }));
}
