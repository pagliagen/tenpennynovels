/**
 * Dati della scheda inviati al client: whitelist per ruolo (default-deny).
 * Un campo nuovo del modello Character NON arriva a nessuno finché non lo si
 * elenca qui.
 */
import type { SheetViewer } from './access';

/** Visibili a chiunque apra la scheda */
export const PUBLIC_SHEET_FIELDS = [
  '_id',
  'name',
  'firstName',
  'surname',
  'playerStatus',
  'avatar',
  'profileImage',
  'audioTheme',
  'apparentAge',
  'gender',
  'currentOccupation',
  'height',
  'weight',
  'eyeColor',
  'hairColor',
  'visibleMarks',
  'physicalDescription',
  'publicDescription',
  'createdAt',
  'lastActive'
] as const;

/** Solo proprietario e master */
export const PRIVATE_SHEET_FIELDS = [
  'age',
  'birthDate',
  'birthPlace',
  'nationality',
  'maritalStatus',
  'educationTitle',
  'criminalRecord',
  'pathologies',
  'illnesses',
  'hiddenMarks',
  'privateDescription',
  'background',
  'stats',
  'derived',
  'reviewHistory',
  'personalityTraits',
  // direbbe agli altri se è un PNG o un personaggio del master
  'characterType'
] as const;

const BACKGROUND_SECTIONS: Array<[key: string, label: string]> = [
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

export interface PrivateSection {
  key: string;
  label: string;
  text: string;
}

type Source = Record<string, any>;

/** Il BG privato: tutti i campi del wizard e la biografia privata, uno sotto l'altro */
export function buildPrivateSections(character: Source): PrivateSection[] {
  const background: Source = character.background ?? {};
  const sections: PrivateSection[] = BACKGROUND_SECTIONS.map(([key, label]) => ({
    key,
    label,
    text: String(background[key] ?? '').trim()
  }));
  sections.push({
    key: 'privateDescription',
    label: 'Biografia privata',
    text: String(character.privateDescription ?? '').trim()
  });
  return sections.filter((section) => section.text);
}

function pick(source: Source, fields: readonly string[]): Source {
  const result: Source = {};
  for (const field of fields) {
    if (source[field] !== undefined) result[field] = source[field];
  }
  return result;
}

export interface SheetExtras {
  occupation?: { _id: string; name: string; description?: string; contacts?: string };
  skills: Record<string, unknown>;
  equipment: Array<{ _id: string }>;
}

/** L'abito indossato, o niente */
function activeOutfit(character: Source): Source | undefined {
  const id = character.activeOutfitId && String(character.activeOutfitId);
  const outfit = id ? (character.wardrobe ?? []).find((o: Source) => String(o._id) === id) : undefined;
  return outfit && toOutfit(outfit);
}

function toOutfit(outfit: Source): Source {
  return {
    _id: String(outfit._id),
    name: outfit.name,
    imageUrl: outfit.imageUrl,
    description: outfit.description || undefined
  };
}

/** Occupazione del catalogo, corretta da ciò che il master ha scritto sul personaggio */
function sheetOccupation(character: Source, catalog: SheetExtras['occupation']): Source | undefined {
  const { profession, contacts } = character.sheetOverrides ?? {};
  if (!catalog && !profession && !contacts) return undefined;
  return {
    _id: catalog?._id,
    name: profession || catalog?.name,
    // la descrizione del catalogo parlerebbe del mestiere sostituito
    description: profession ? undefined : catalog?.description,
    contacts: contacts || catalog?.contacts
  };
}

export function buildSheetDto(character: Source, viewer: SheetViewer, extras: SheetExtras) {
  const insider = viewer.isOwner || viewer.isMaster;
  const publicData: Source = {
    ...pick(character, PUBLIC_SHEET_FIELDS),
    publicBackground: character.publicDescription || undefined,
    activeOutfit: activeOutfit(character)
  };

  const occupation = sheetOccupation(character, extras.occupation);
  if (occupation?.name) {
    const { _id, name, description } = occupation;
    publicData.occupation = { _id, name, description };
  }

  if (!insider) {
    return { character: publicData, visibleSkills: [] as string[], visibleEquipment: [] as string[] };
  }

  const privateSections = buildPrivateSections(character);
  return {
    character: {
      ...publicData,
      ...pick(character, PRIVATE_SHEET_FIELDS),
      ...(occupation ? { occupation } : {}),
      // I PV veri stanno in `combat`, dove li scrivono i confronti
      currentHP: character.combat?.currentHP,
      maxHP: character.combat?.maxHP,
      wardrobe: (character.wardrobe ?? []).map(toOutfit),
      privateSections,
      privateBackground: privateSections.map((s) => `${s.label}\n${s.text}`).join('\n\n') || undefined,
      skills: extras.skills,
      equipment: extras.equipment
    },
    visibleSkills: Object.keys(extras.skills),
    visibleEquipment: extras.equipment.map((item) => item._id.toString())
  };
}
