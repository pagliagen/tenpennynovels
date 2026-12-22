/**
 * Controlli di qualità su una battuta generata, confrontata con le ultime
 * battute dello stesso bot. Un modello piccolo copia sé stesso dal contesto
 * (stesse immagini, stesse aperture) e a volte scrive le azioni in prima
 * persona: lo si rileva qui e il responder rigenera con un feedback preciso.
 */

export type Issue =
  | { type: 'short'; chars: number; min: number }
  | { type: 'long'; chars: number; max: number }
  | { type: 'repeat'; phrases: string[] }
  | { type: 'opener'; words: string }
  | { type: 'person'; word: string }
  | { type: 'invented'; names: string[] }
  | { type: 'register'; forms: string[]; keep: string }
  | { type: 'gender'; words: string[]; gender: 'male' | 'female' };

const SHINGLE = 3;
/** Una frase ripetuta di almeno questa lunghezza (in parole) è sempre un problema. */
const MIN_REPEATED_PHRASE_WORDS = 4;
/** Oppure bastano tre trigrammi condivisi sparsi. */
const MAX_SHARED_SHINGLES = 2;

/** Avverbi e preposizioni in -o che aprono un'azione senza essere un verbo in prima persona. */
const NOT_A_VERB = new Set(['adesso', 'dietro', 'intanto', 'subito', 'ancora', 'poco', 'dopo', 'come', 'sotto', 'sopra', 'molto', 'piano', 'solo', 'ormai', 'quando', 'sempre']);

function words(text: string): string[] {
  return text.toLowerCase().replace(/['’]/g, ' ').match(/[a-zàèéìòù]+/g) ?? [];
}

function shingles(ws: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + SHINGLE <= ws.length; i++) out.push(ws.slice(i, i + SHINGLE).join(' '));
  return out;
}

/** Tre parole brevi di fila ("che non si") sono grammatica, non ripetizione. */
function isTrivial(shingle: string): boolean {
  return shingle.split(' ').every((w) => w.length <= 3);
}

function repeatedPhrases(draft: string[], previous: Set<string>): { phrases: string[]; shared: number } {
  const sh = shingles(draft);
  const hit = sh.map((s) => previous.has(s) && !isTrivial(s));
  const phrases: string[] = [];
  let shared = 0;
  let i = 0;
  while (i < hit.length) {
    if (!hit[i]) { i++; continue; }
    let j = i;
    while (j + 1 < hit.length && hit[j + 1]) j++;
    shared += j - i + 1;
    phrases.push(draft.slice(i, j + SHINGLE).join(' '));
    i = j + 1;
  }
  return { phrases, shared };
}

/** Titoli che introducono un nome proprio: "Mrs. Halloway", "Ispettore Grey". */
const TITLED_NAME = /\b(?:Mrs?\.?|Miss|Lady|Lord|Sir|Madame|Signor[ae]?|Dottor[e]?|Ispettor[e]?|Inspector|Padre|Reverendo|Capitano|Sergente)\s+([A-ZÀ-Ý][a-zà-ÿ]+)/g;

/** Il meteo è un classico: un 12B lo aggiunge per "atmosfera" anche se nessuno ne ha parlato. */
const WEATHER = /\b(pioggia|pioggerella|piove|nebbia|neve|nevica|temporale|tuono|tuoni|vento|grandine)\b/gi;

/** Maiuscole che non sono nomi inventati: luoghi e istituzioni di sfondo, titoli senza nome, espressioni fisse. */
const CAPITAL_ALLOWED = new Set([
  'londra', 'inghilterra', 'tamigi', 'impero', 'regina', 'dio', 'signore', 'signora', 'signorina', 'madame', 'natale', 'pasqua',
  'domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'altezza', 'maestà', 'eccellenza', 'inglese', 'italiano',
]);

/**
 * Nomi propri a metà frase che non compaiono in persona, chat, rapporto o luoghi mostrati:
 * il modello li ha inventati («la locanda Blue Boar», «vicino al molo di Cutler»).
 * Salta le parole a inizio frase o azione (la maiuscola è sintattica).
 */
function unknownProperNames(draft: string, known: string): string[] {
  const out = new Set<string>();
  for (const m of draft.matchAll(/[A-ZÀ-Ý][a-zà-ÿ']{3,}/g)) {
    const word = m[0];
    const before = draft.slice(0, m.index).trimEnd();
    if (before === '' || /[.!?*:"“«…—-]$/.test(before)) continue;
    const lower = word.toLowerCase();
    if (CAPITAL_ALLOWED.has(lower) || known.includes(lower)) continue;
    out.add(word);
  }
  return [...out];
}

function inventedNames(draft: string, knownText: string): string[] {
  const known = knownText.toLowerCase();
  const names = new Set<string>();
  for (const [word] of draft.matchAll(WEATHER)) {
    if (!known.includes(word.toLowerCase())) names.add(word);
  }
  for (const [, surname] of draft.matchAll(TITLED_NAME)) {
    if (surname && !known.includes(surname.toLowerCase())) names.add(surname);
  }
  for (const name of unknownProperNames(draft, known)) names.add(name);
  return [...names];
}

/**
 * @param knownText tutto il testo da cui un nome può legittimamente venire
 *   (persona, nomi e battute della chat): un nome con titolo che non compare
 *   lì è stato inventato dal modello.
 */
export interface LengthBounds { minChars: number; maxChars: number }

/** Tolleranza del 10%: la misura chiesta è «più o meno», e una revisione costa due chiamate. */
const LENGTH_TOLERANCE = 0.1;

/** Di quanti caratteri la battuta sta fuori dall'intervallo (0 = dentro). */
export function lengthGap(text: string, { minChars, maxChars }: LengthBounds): number {
  return Math.max(0, minChars - text.length, text.length - maxChars);
}

export interface Audience { gender?: 'male' | 'female' | undefined }

const speechOf = (text: string): string => text.replace(/\*[^*]*\*/g, ' ');
/** Marcatori inequivocabili di come si dà del tu, del voi o del Lei (solo nel parlato). */
const FORMS: Record<string, RegExp> = {
  tu: /(?<![\p{L}])(tu|tuo|tua|tuoi|tue|ti|sei|hai|puoi|vuoi|devi|dimmi|dammi|bevi|vieni|siediti|cerchi|mettiti|calmati|fermati|controllati|alzati|rilassati|spostati|avvicinati|smettila|vattene|taci|stai)(?![\p{L}])/giu,
  voi: /(?<![\p{L}])(voi|vostro|vostra|vostri|vostre|vi|siete|avete|potete|volete|dovete|ditemi|ditemelo|desiderate|cercate|bevete|venite|ve (?:lo|la|li|le|ne)|accomodatevi|sedetevi|prendete|fate|dite|scusate|aspettate|restate|tenete|\p{L}+tevi)(?![\p{L}])/giu,
  Lei: /(?<![\p{L}])([Ll]ei|desidera|gradisce|[Ss]i accomodi|[Ss]e vuole|[Ss]e desidera|[Ss]i segga|[Mm]i faccia|[Mm]i dica|[Pp]renda|[Aa]spetti|[Ss]cusi|[Bb]adi|Le (?:do|offro|serve|dico|garantisco|prometto|servo))(?![\p{L}])/gu,
};
/** Le forme usate nel testo, dalla più frequente. */
function registerOf(text: string): string[] {
  const speech = speechOf(text);
  return Object.entries(FORMS).map(([name, re]) => [name, (speech.match(re) ?? []).length] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([name]) => name);
}
const WRONG_FOR_MALE = /(?<![\p{L}])(benvenuta|straniera|amica|signora|signorina)(?![\p{L}])/giu;
const WRONG_PRONOUN_FOR_MALE = /(?<![\p{L}])(di lei|a lei|con lei|verso di lei|guardarla|osservarla|fissarla|servirla|ascoltarla)(?![\p{L}])/giu;
const WRONG_PRONOUN_FOR_FEMALE = /(?<![\p{L}])(di lui|a lui|con lui|verso di lui|guardarlo|osservarlo|fissarlo|servirlo|ascoltarlo)(?![\p{L}])/giu;
const WRONG_FOR_FEMALE = /(?<![\p{L}])(benvenuto|straniero|amico)(?![\p{L}])/giu;

export function findIssues(draft: string, previousOwn: string[], knownText = '', bounds?: LengthBounds, audience: Audience = {}): Issue[] {
  const issues: Issue[] = [];
  if (bounds && draft.length < bounds.minChars * (1 - LENGTH_TOLERANCE)) issues.push({ type: 'short', chars: draft.length, min: bounds.minChars });
  if (bounds && draft.length > bounds.maxChars * (1 + LENGTH_TOLERANCE)) issues.push({ type: 'long', chars: draft.length, max: bounds.maxChars });
  const draftWords = words(draft);

  const previousShingles = new Set(previousOwn.flatMap((p) => shingles(words(p))));
  const { phrases, shared } = repeatedPhrases(draftWords, previousShingles);
  const long = phrases.filter((p) => p.split(' ').length >= MIN_REPEATED_PHRASE_WORDS);
  if (long.length > 0 || shared > MAX_SHARED_SHINGLES) {
    issues.push({ type: 'repeat', phrases: long.length > 0 ? long : phrases });
  }

  const opener = draftWords.slice(0, SHINGLE).join(' ');
  if (opener && previousOwn.some((p) => words(p).slice(0, SHINGLE).join(' ') === opener)) {
    issues.push({ type: 'opener', words: opener });
  }

  if (knownText) {
    const names = inventedNames(draft, knownText);
    if (names.length > 0) issues.push({ type: 'invented', names });
  }

  for (const [, action] of draft.matchAll(/\*([^*]+)\*/g)) {
    const first = words(action ?? '')[0];
    if (first && first.length >= 4 && first.endsWith('o') && !NOT_A_VERB.has(first)) {
      issues.push({ type: 'person', word: first });
      break;
    }
    // «abbassando anch'io il volume»: nelle azioni il bot parla di sé in terza persona.
    const self = /(?<![\p{L}])(io|mio|mia|miei|mie|me stesso)(?![\p{L}])/iu.exec(action ?? '');
    if (self) {
      issues.push({ type: 'person', word: self[0] });
      break;
    }
  }

  // Del tu, del voi o del Lei se ne usa uno solo, nella battuta e di battuta in battuta.
  const forms = registerOf(draft);
  const before = previousOwn.map(registerOf).find((f) => f.length === 1)?.[0];
  if (forms.length > 1 || (forms.length === 1 && before && forms[0] !== before)) {
    issues.push({ type: 'register', forms, keep: before ?? forms[0] ?? 'voi' });
  }
  if (audience.gender) {
    const wrong = [...speechOf(draft).matchAll(audience.gender === 'male' ? WRONG_FOR_MALE : WRONG_FOR_FEMALE)].map((m) => m[0]);
    // Anche nelle azioni: «si volta verso di lei», «lo guarda» riferiti a chi ha l'altro genere (in una chat a due, l'altro è lui o lei).
    const pronouns = audience.gender === 'male' ? WRONG_PRONOUN_FOR_MALE : WRONG_PRONOUN_FOR_FEMALE;
    wrong.push(...[...draft.matchAll(pronouns)].map((m) => m[0]));
    if (wrong.length > 0) issues.push({ type: 'gender', words: [...new Set(wrong.map((w) => w.toLowerCase()))], gender: audience.gender });
  }

  return issues;
}

/** Istruzione da aggiungere al prompt del tentativo successivo. */
export function issueFeedback(issues: Issue[]): string {
  return issues
    .map((issue) => {
      switch (issue.type) {
        case 'repeat':
          return `Hai già usato queste espressioni nei messaggi precedenti, NON riusarle né riformularle: ${issue.phrases.map((p) => `«${p}»`).join(', ')}. Cambia gesto, immagine e parole.`;
        case 'short':
          return `La battuta è troppo corta (${issue.chars} caratteri): ne servono almeno ${issue.min}.`;
        case 'long':
          return `La battuta è troppo lunga (${issue.chars} caratteri): al massimo ${issue.max}.`;
        case 'opener':
          return `Non aprire di nuovo con «${issue.words}»: inizia con un gesto o una frase diversa.`;
        case 'invented':
          return `Hai nominato ${issue.names.map((n) => `«${n}»`).join(', ')}, che nessuno ha menzionato: non esiste. Non introdurre persone o nomi nuovi.`;
        case 'register':
          return `Dai del «${issue.keep}» a chi ti parla, sempre: non mescolare «tu», «voi» e «Lei», né nella stessa battuta né rispetto alle battute precedenti.`;
        case 'gender':
          return `Chi ti parla è ${issue.gender === 'male' ? 'un uomo' : 'una donna'}: ${issue.words.map((w) => `«${w}»`).join(', ')} è al genere sbagliato. Usa ${issue.gender === 'male' ? 'il maschile' : 'il femminile'}.`;
        case 'person':
          return `Le azioni tra asterischi vanno in TERZA persona (es. «alza», «prende», «porge»), non «${issue.word}».`;
      }
    })
    .join(' ');
}
