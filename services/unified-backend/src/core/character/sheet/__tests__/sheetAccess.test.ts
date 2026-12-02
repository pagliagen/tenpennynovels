import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isSheetMaster, resolveSheetViewer, sheetCapabilities } from '../access';
import { PRIVATE_SHEET_FIELDS, buildPrivateSections, buildSheetDto } from '../dto';

const character: Record<string, any> = {
  _id: 'c1',
  userId: 'owner',
  name: 'clementine',
  firstName: 'Clementine',
  playerStatus: 'approved',
  publicDescription: 'Testo pubblico',
  privateDescription: 'Biografia riservata',
  background: { briefHistory: 'Storia', secrets: 'Segreto' },
  hiddenMarks: 'cicatrice',
  age: 31,
  stats: { strength: 45 },
  derived: { sanity: 60 },
  reviewHistory: [{ action: 'approve' }],
  characterPermissions: ['x'],
  gameplayRoles: ['player'],
  isGestore: false,
  notes: 'interne',
  activeOutfitId: 'o2',
  wardrobe: [
    { _id: 'o1', name: 'Abito da sera', imageUrl: '/sera.jpg' },
    { _id: 'o2', name: 'Abito da giorno', imageUrl: '/giorno.jpg' }
  ]
};

const extras = { skills: { s1: { total: 50 } }, equipment: [{ _id: 'i1' }] };

const outsider = { isOwner: false, isMaster: false, actorApproved: true };
const owner = { isOwner: true, isMaster: false, actorApproved: true };
const master = { isOwner: false, isMaster: true, actorApproved: true };

describe('isSheetMaster', () => {
  it('vale per master e gestore approvati', () => {
    assert.equal(isSheetMaster({ playerStatus: 'approved', gameplayRoles: ['master'] }), true);
    assert.equal(isSheetMaster({ playerStatus: 'approved', isGestore: true }), true);
  });

  it('non vale per bozza o in attesa, nemmeno con gestore o permesso esplicito', () => {
    for (const playerStatus of ['draft', 'pending']) {
      assert.equal(isSheetMaster({ playerStatus, gameplayRoles: ['master'] }), false);
      assert.equal(isSheetMaster({ playerStatus, isGestore: true }), false);
      assert.equal(
        isSheetMaster({ playerStatus, characterPermissions: ['game:character:read:others:private'] }),
        false
      );
    }
  });

  it('non vale per giocatori, moderatori o richieste senza personaggio', () => {
    assert.equal(isSheetMaster({ playerStatus: 'approved', gameplayRoles: ['player'] }), false);
    assert.equal(isSheetMaster({ playerStatus: 'approved', gameplayRoles: ['moderatore'] }), false);
    assert.equal(isSheetMaster(undefined), false);
  });
});

describe('sheetCapabilities', () => {
  it('altro giocatore: solo piuma e passa oggetto', () => {
    const caps = sheetCapabilities(outsider, 'approved');
    const enabled = Object.entries(caps).filter(([, v]) => v).map(([k]) => k).sort();
    assert.deepEqual(enabled, ['giveItem', 'sendOffGameMessage']);
    assert.equal(sheetCapabilities(outsider, 'draft').giveItem, false);
    assert.equal(sheetCapabilities({ ...outsider, actorApproved: false }, 'approved').giveItem, false);
  });

  it('proprietario: usa la scheda ma non fa il master', () => {
    const caps = sheetCapabilities(owner, 'approved');
    assert.equal(caps.writeDiary && caps.spendSkillPoints && caps.editMusic && caps.editPublicBackground, true);
    assert.equal(
      caps.editAnagraphic || caps.editPrivateBackground || caps.editStats || caps.writeMasterNotes || caps.sendOffGameMessage,
      false
    );
  });

  it('master: modifica tutto tranne la musica altrui', () => {
    const caps = sheetCapabilities(master, 'approved');
    assert.equal(caps.editAnagraphic && caps.editPrivateBackground && caps.writeMasterNotes && caps.editItems, true);
    assert.equal(caps.editMusic, false);
    assert.equal(caps.editRoleSummary, false);
    assert.equal(sheetCapabilities(owner, 'approved').editRoleSummary, true);
    assert.equal(caps.giveItem, false);
  });

  it('wizard: solo il proprietario di una bozza, anche se è master', () => {
    assert.equal(sheetCapabilities(owner, 'draft').openWizard, true);
    assert.equal(sheetCapabilities({ isOwner: true, isMaster: true, actorApproved: true }, 'draft').openWizard, true);
    assert.equal(sheetCapabilities(owner, 'pending').openWizard, false);
    assert.equal(sheetCapabilities(owner, 'approved').openWizard, false);
    assert.equal(sheetCapabilities(master, 'draft').openWizard, false);
    assert.equal(sheetCapabilities(outsider, 'draft').openWizard, false);
  });

  it('riconosce il proprietario anche con ObjectId', () => {
    assert.equal(resolveSheetViewer({ toString: () => 'owner' }, 'owner', undefined).isOwner, true);
  });
});

describe('buildSheetDto', () => {
  it('altro giocatore: nessun campo riservato né interno', () => {
    const dto = buildSheetDto(character, outsider, extras);
    const keys = Object.keys(dto.character);
    for (const field of [...PRIVATE_SHEET_FIELDS, 'privateSections', 'privateBackground', 'skills', 'equipment', 'userId', 'gameplayRoles', 'characterPermissions', 'isGestore', 'notes', 'wardrobe', 'characterType']) {
      assert.equal(keys.includes(field), false, `campo esposto: ${field}`);
    }
    assert.equal(JSON.stringify(dto).includes('Segreto'), false);
    assert.equal(JSON.stringify(dto).includes('Storia'), false);
    assert.equal(dto.character.publicBackground, 'Testo pubblico');
    assert.deepEqual(dto.visibleSkills, []);
    assert.deepEqual(dto.visibleEquipment, []);
  });

  it('PV da combat; esperienza e contatti del master vincono sul catalogo', () => {
    const edited = { ...character, combat: { currentHP: 4, maxHP: 10 }, sheetOverrides: { profession: 'Spia', contacts: 'informatori' } };
    const occupation = { _id: 'o', name: 'Medico', description: 'cura', contacts: 'colleghi' };
    const dto = buildSheetDto(edited, owner, { ...extras, occupation });
    assert.equal(dto.character.currentHP, 4);
    assert.deepEqual([dto.character.occupation.name, dto.character.occupation.contacts], ['Spia', 'informatori']);
    const seen = buildSheetDto(edited, outsider, { ...extras, occupation });
    assert.equal(JSON.stringify(seen).includes('informatori'), false);
    assert.equal('currentHP' in seen.character, false);
  });

  it('guardaroba: agli estranei solo l\'abito indossato', () => {
    const dto = buildSheetDto(character, outsider, extras);
    assert.equal(dto.character.activeOutfit.name, 'Abito da giorno');
    assert.equal(JSON.stringify(dto).includes('sera'), false);
    assert.equal(buildSheetDto(character, owner, extras).character.wardrobe.length, 2);
    const naked = buildSheetDto({ ...character, activeOutfitId: null }, outsider, extras);
    assert.equal(naked.character.activeOutfit, undefined);
  });

  it('proprietario e master: riservato sì, campi interni no', () => {
    for (const viewer of [owner, master]) {
      const dto = buildSheetDto(character, viewer, extras);
      assert.equal(dto.character.age, 31);
      assert.deepEqual(dto.visibleSkills, ['s1']);
      assert.equal('userId' in dto.character, false);
      assert.equal('characterPermissions' in dto.character, false);
    }
  });

  it('il BG privato elenca in ordine i campi del wizard e la biografia', () => {
    assert.deepEqual(
      buildPrivateSections(character).map((s) => s.key),
      ['briefHistory', 'secrets', 'privateDescription']
    );
  });
});
