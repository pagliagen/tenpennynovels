/**
 * Character API Types
 *
 * Definisce interfacce per Character entity e relative API responses.
 */

import type { ApiResponse } from './common';

export interface Character {
  _id: string;
  userId: string;
  user?: {
    _id: string;
    username: string;
    email: string;
  };
  name: string;
  surname: string;
  fullName: string;
  characterType: 'pg_principale' | 'pg_master' | 'png';
  referentCharacterId?: string;
  referent?: {
    _id: string;
    name: string;
  };
  age: number;
  gender: 'male' | 'female' | 'other';
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'inactive';
  /** Stato reale restituito da GET /admin/characters (a differenza di `status` sopra, che il backend non valorizza mai). */
  playerStatus?: 'draft' | 'pending' | 'approved';
  approvalStatus: {
    status: 'pending' | 'approved' | 'rejected';
    reviewedBy?: string;
    reviewedAt?: string;
    rejectionReason?: string;
  };
  biography: {
    appearance: string;
    personality: string;
    background: string;
    goals: string;
  };
  prestavolto?: string;
  prestavoltoStatus?: 'approved' | 'pending_duplicate' | null;
  prestavoltoApprovedBy?: string;
  prestavoltoApprovedAt?: string;
  /** Dalla lista admin: nome già risolto (prima arrivava l'`_id` grezzo e le colonne restavano vuote). */
  occupation?: {
    _id: string;
    name: string;
    category?: string;
  } | null;
  location?: {
    _id: string;
    name: string;
    slug: string;
  };
  /** Dalle finanze del personaggio (create all'approvazione): `null` finché non è approvato. */
  socialClass?: {
    value: string;
    name: string;
  } | null;
  skills: CharacterSkill[];
  relationships: CharacterRelation[];
  inventory: {
    items: InventoryItem[];
    money: number;
    currency: string;
  };
  stats: {
    health: number;
    maxHealth: number;
    energy: number;
    maxEnergy: number;
    reputation: number;
  };
  activity: {
    lastActiveAt: string | null;
    messagesSent: number;
    actionsPerformed: number;
    eventsParticipated: number;
  };
  avatar?: string; // URL to character avatar image
  currentLocation?: {
    _id: string;
    name: string | null;
    slug: string | null;
  } | null;

  metadata: {
    createdAt: string;
    /** Quando è stato inviato in approvazione (la lista «In attesa» ordina e mostra questa, non la creazione). */
    submittedAt?: string | null;
    approvedAt?: string | null;
    rejectedAt?: string | null;
    updatedAt: string;
    createdBy: string;
    isNPC: boolean;
    isPublic: boolean;
  };

  // Granular permission system
  isGestore: boolean;
  /** Ruoli reali del personaggio (`player` = «Personaggio»). */
  gameplayRoles: GameplayRole[];
  /** Override di gioco: `game:chat:send` concede, `-game:chat:send` nega. */
  characterPermissions: string[];
  /** Override del pannello: `characters.detail.read` concede, `-characters.detail.read` nega. */
  adminPermissions?: string[];
}

export type GameplayRole = 'player' | 'master' | 'moderatore';

export interface CharacterSkill {
  _id: string;
  skillId: string;
  skillName: string;
  level: number;
  experience: number;
  category: string;
}

export interface CharacterRelation {
  _id: string;
  targetCharacterId: string;
  targetCharacterName: string;
  type: 'friend' | 'enemy' | 'family' | 'romantic' | 'business' | 'acquaintance';
  strength: number;
  notes?: string;
}

export interface InventoryItem {
  _id: string;
  itemId: string;
  itemName: string;
  quantity: number;
  equipped: boolean;
}

export interface CharacterListParams {
  page: number;
  pageSize: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
  /** Gli unici stati che il backend distingue (prima la UI ne offriva altri tre che non filtravano nulla). */
  status?: 'draft' | 'pending' | 'approved';
  userId?: string;
  /** Uno dei 10 valori di `SocialClass` (`working_class`, `wealthy`…), non un numero. */
  socialClass?: string;
  characterType?: 'pg_principale' | 'pg_master' | 'png';
  isGestore?: boolean;
}

export interface CharacterListResponse {
  list: Character[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface UpdateCharacterData {
  name?: string;
  surname?: string;
  age?: number;
  gender?: 'male' | 'female' | 'other';
  avatar?: string;
  status?: 'pending' | 'approved' | 'rejected' | 'active' | 'inactive';
  biography?: {
    appearance?: string;
    personality?: string;
    background?: string;
    goals?: string;
  };
  occupation?: string;
  location?: string;
  // Permission fields (used by /characters/permissions page)
  isGestore?: boolean;
  gameplayRoles?: GameplayRole[];
  characterPermissions?: string[];
  adminPermissions?: string[];
}

export interface ApproveCharacterData {
  notes?: string;
}

export interface RejectCharacterData {
  note: string;
}

/** Voce dello storico revisioni, con chi ha deciso (nel DB c'è solo l'id utente). */
export interface CharacterReviewEntry {
  _id: string;
  action: 'approve' | 'reject' | 'draft' | string;
  note: string;
  reviewedAt: string | null;
  reviewedBy: { _id: string; username: string | null };
}

/** Risposta di `GET /admin/characters/:id`: tutto ciò che serve a chi deve approvare. */
export interface CharacterReviewDetail {
  _id: string;
  characterName: string;
  characterSurname: string;
  username: string;
  email: string;
  age?: number;
  apparentAge?: number;
  gender?: string;
  birthPlace: string;
  /** Anagrafica del wizard: stringhe vuote se non compilate. */
  birthDate?: string;
  height?: string;
  weight?: string;
  eyeColor?: string;
  hairColor?: string;
  visibleMarks?: string;
  /** Riservati allo staff. */
  hiddenMarks?: string;
  maritalStatus?: string;
  educationTitle?: string;
  criminalRecord?: string;
  illnesses?: string;
  pathologies?: string;
  currentOccupation?: string;
  physicalDescription: string;
  publicDescription: string;
  privateDescription: string;
  playerStatus: 'draft' | 'pending' | 'approved';
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  occupation?: { _id?: string; name?: string; description?: string; category?: string } | string | null;
  /** `predicted`: il personaggio non ha ancora un conto, è la classe che l'approvazione assegnerebbe (da `financeSkill`). */
  socialClass: { value: string; name: string; predicted?: boolean; financeSkill?: number } | null;
  stats: Record<string, number> | null;
  derived: Record<string, number | string> | null;
  skills: Array<{
    _id: string;
    name: string;
    category: string | null;
    total: number;
    base: number | null;
    manualPoints: number | null;
    occupationBonus: number | null;
  }>;
  backgroundCompleted: boolean;
  background: Partial<Record<
    | 'briefHistory' | 'significantEvents' | 'importantRelationships' | 'personality' | 'ideology'
    | 'significantPlaces' | 'fearsAndPhobias' | 'secrets' | 'goalsAndMotivations',
    string
  >>;
  equipment: Array<{ _id: string; name: string; quantity: number; source: 'character' | 'occupation'; category?: string }>;
  prestavolto?: string | null;
  reviewHistory: CharacterReviewEntry[];
  rejectionReason: string | null;
}

/** Risposta di `GET /admin/characters/permissions-catalog`. */
export interface PermissionsCatalog {
  roles: Array<{ value: GameplayRole; label: string }>;
  game: string[];
  admin: string[];
  gameRoleGrants: Record<GameplayRole, string[]>;
  adminRoleGrants: Record<GameplayRole, string[]>;
}
