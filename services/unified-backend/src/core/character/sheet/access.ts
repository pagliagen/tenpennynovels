/**
 * Chi guarda una scheda personaggio e cosa può fare.
 *
 * Unica sorgente per la scheda di gioco: i controller non devono ricalcolare
 * `gameplayRoles.includes('master') || isGestore`, che ignorava lo stato del
 * personaggio (un master in bozza leggeva e modificava le schede altrui).
 */
import { canReadOthersPrivate } from '../../../config/permissions/game';

export interface SheetActorCharacter {
  playerStatus?: string;
  isGestore?: boolean;
  gameplayRoles?: string[];
  characterPermissions?: string[];
}

export interface SheetViewer {
  isOwner: boolean;
  /** Solo con un personaggio APPROVATO con poteri da master o gestore */
  isMaster: boolean;
  /** Il personaggio con cui si guarda è approvato: serve per cedergli o cedere oggetti */
  actorApproved: boolean;
}

/**
 * Matrice delle tre viste (proprietario, altro giocatore, master).
 * Proprietario e master si sommano.
 */
export interface SheetCapabilities {
  /** Il proprietario di una bozza non ha ancora una scheda: va completata nel wizard */
  openWizard: boolean;
  /** BG privato, diario, skill, inventario, note master (lettura) */
  viewPrivate: boolean;
  editAnagraphic: boolean;
  editPublicBackground: boolean;
  editPrivateBackground: boolean;
  editStats: boolean;
  spendSkillPoints: boolean;
  editSkills: boolean;
  writeDiary: boolean;
  /** Titolo e riassunto delle role: riflessione privata, solo il proprietario */
  editRoleSummary: boolean;
  manageInventory: boolean;
  editItems: boolean;
  writeMasterNotes: boolean;
  editImages: boolean;
  editMusic: boolean;
  manageWardrobe: boolean;
  sendOffGameMessage: boolean;
  /** "Passa oggetto": chi guarda cede un proprio oggetto a questo personaggio */
  giveItem: boolean;
}

export function isSheetMaster(actor: SheetActorCharacter | undefined | null): boolean {
  if (!actor || actor.playerStatus !== 'approved') return false;
  return canReadOthersPrivate(
    actor.playerStatus,
    !!actor.isGestore,
    actor.gameplayRoles ?? [],
    actor.characterPermissions ?? []
  );
}

export function resolveSheetViewer(
  targetUserId: unknown,
  viewerUserId: string,
  actor: SheetActorCharacter | undefined | null
): SheetViewer {
  return {
    isOwner: String(targetUserId) === viewerUserId,
    isMaster: isSheetMaster(actor),
    actorApproved: actor?.playerStatus === 'approved'
  };
}

export function sheetCapabilities(viewer: SheetViewer, targetStatus: string | undefined): SheetCapabilities {
  const { isOwner, isMaster } = viewer;
  const insider = isOwner || isMaster;
  return {
    openWizard: isOwner && targetStatus === 'draft',
    viewPrivate: insider,
    editAnagraphic: isMaster,
    editPublicBackground: insider,
    editPrivateBackground: isMaster,
    editStats: isMaster,
    spendSkillPoints: insider,
    editSkills: isMaster,
    writeDiary: insider,
    editRoleSummary: isOwner,
    manageInventory: insider,
    editItems: isMaster,
    writeMasterNotes: isMaster,
    editImages: insider,
    editMusic: isOwner,
    manageWardrobe: insider,
    sendOffGameMessage: !isOwner,
    giveItem: !insider && viewer.actorApproved && targetStatus === 'approved'
  };
}
