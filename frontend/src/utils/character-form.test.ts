import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyCharacterFormData,
  characterToFormData,
  validateCharacterForm,
  buildCreateCharacterPayload,
  buildUpdateCharacterPayload,
} from './character-form.js';
import type { CampaignCharacter, CampaignSummary } from '../types/campaign.js';

function makeCampaign(partial: Partial<CampaignSummary>): CampaignSummary {
  return partial as unknown as CampaignSummary;
}

function makeCharacter(partial: Partial<CampaignCharacter>): CampaignCharacter {
  return {
    id: 42,
    userId: 5,
    campagneId: 7,
    name: 'Kaelen',
    concept: 'Guerrier',
    avatar: '/files/avatar.png',
    publicDescription: '<p>Public</p>',
    privateDescription: '<p>Secret</p>',
    technical: '<p>FOR 12</p>',
    statut: 1,
    catId: 3,
    categoryName: 'Alliés',
    isPlayer: true,
    persoFields: null,
    sheetValues: null,
    widgets: null,
    ...partial,
  } as CampaignCharacter;
}

describe('character-form utils', () => {
  describe('emptyCharacterFormData', () => {
    it('retourne des valeurs vides sans campagne', () => {
      const data = emptyCharacterFormData(null);
      assert.equal(data.name, '');
      assert.equal(data.concept, '');
      assert.equal(data.avatar, '');
      assert.equal(data.catId, null);
      assert.equal(data.assignedUserId, null);
      assert.equal(data.statut, 0);
      assert.equal(data.publicDescription, '');
      assert.equal(data.privateDescription, '');
      assert.equal(data.technical, '');
      assert.deepEqual(data.persoFields, {});
      assert.deepEqual(data.sheetValues, {});
      assert.deepEqual(data.widgets, []);
    });

    it('initialise la fiche technique depuis le template de la campagne', () => {
      const campaign = makeCampaign({ template: '<p>Template</p>' });
      const data = emptyCharacterFormData(campaign);
      assert.equal(data.technical, '<p>Template</p>');
    });

    it('initialise les widgets depuis ceux de la campagne', () => {
      const campaign = makeCampaign({
        widgets: '[{"id":"w1","name":"PV","type":"jauge","low":0,"up":10,"value":5}]',
      });
      const data = emptyCharacterFormData(campaign);
      assert.equal(data.widgets.length, 1);
      assert.equal(data.widgets[0].name, 'PV');
    });
  });

  describe('characterToFormData', () => {
    it('mappe tous les champs du personnage', () => {
      const character = makeCharacter({
        persoFields: '<input type="hidden" id="force_hidden" value="12">',
        sheetValues: '{"niveau":3}',
        widgets: '[{"id":"w1","name":"PV","type":"jauge","low":0,"up":10,"value":8}]',
      });
      const data = characterToFormData(character, null);
      assert.equal(data.name, 'Kaelen');
      assert.equal(data.concept, 'Guerrier');
      assert.equal(data.avatar, '/files/avatar.png');
      assert.equal(data.catId, 3);
      assert.equal(data.assignedUserId, 5);
      assert.equal(data.statut, 1);
      assert.equal(data.publicDescription, '<p>Public</p>');
      assert.equal(data.privateDescription, '<p>Secret</p>');
      assert.equal(data.technical, '<p>FOR 12</p>');
      assert.deepEqual(data.persoFields, { force: '12' });
      assert.deepEqual(data.sheetValues, { niveau: 3 });
      assert.equal(data.widgets.length, 1);
      assert.equal(data.widgets[0].value, 8);
    });

    it('fusionne les widgets de la campagne avec ceux du personnage', () => {
      const campaign = makeCampaign({
        widgets: '[{"id":"w1","name":"PV","type":"jauge","low":0,"up":10,"value":5},{"id":"w2","name":"Hero","type":"token","low":0,"up":5,"value":2}]',
      });
      const character = makeCharacter({
        widgets: '[{"id":"w1","name":"PV","type":"jauge","low":0,"up":10,"value":9}]',
      });
      const data = characterToFormData(character, campaign);
      assert.equal(data.widgets.length, 2);
      const pv = data.widgets.find((w) => w.id === 'w1');
      assert.equal(pv?.value, 9);
    });

    it('gère les champs optionnels absents', () => {
      const character = makeCharacter({
        concept: '',
        avatar: '',
        privateDescription: undefined,
        technical: undefined,
        statut: 0,
        catId: null,
        userId: null,
      });
      const data = characterToFormData(character, null);
      assert.equal(data.concept, '');
      assert.equal(data.avatar, '');
      assert.equal(data.privateDescription, '');
      assert.equal(data.technical, '');
      assert.equal(data.catId, null);
      assert.equal(data.assignedUserId, null);
      assert.deepEqual(data.persoFields, {});
      assert.deepEqual(data.sheetValues, {});
      assert.deepEqual(data.widgets, []);
    });
  });

  describe('validateCharacterForm', () => {
    it("retourne une erreur quand le nom est vide", () => {
      const data = emptyCharacterFormData(null);
      assert.equal(validateCharacterForm(data), 'Le nom du personnage est obligatoire.');
    });

    it('retourne une erreur quand le nom ne contient que des espaces', () => {
      const data = { ...emptyCharacterFormData(null), name: '   ' };
      assert.equal(validateCharacterForm(data), 'Le nom du personnage est obligatoire.');
    });

    it('retourne null quand le nom est renseigné', () => {
      const data = { ...emptyCharacterFormData(null), name: 'Kaelen' };
      assert.equal(validateCharacterForm(data), null);
    });
  });

  describe('buildUpdateCharacterPayload', () => {
    it('ne inclut pas catId/assignedUserId/statut pour un non-MJ', () => {
      const data = {
        ...emptyCharacterFormData(null),
        name: '  Kaelen  ',
        concept: '  Guerrier  ',
        avatar: '  /files/a.png  ',
        catId: 3,
        assignedUserId: 5,
        statut: 1,
        persoFields: { force: '12' },
        sheetValues: { niveau: 3 },
        widgets: [{ id: 'w1', name: 'PV', type: 'jauge' as const, low: 0, up: 10, value: 8 }],
      };
      const payload = buildUpdateCharacterPayload(data, false);
      assert.equal(payload.name, 'Kaelen');
      assert.equal(payload.concept, 'Guerrier');
      assert.equal(payload.avatar, '/files/a.png');
      assert.equal('catId' in payload, false);
      assert.equal('assignedUserId' in payload, false);
      assert.equal('statut' in payload, false);
      assert.equal(payload.persoFields, '<input type="hidden" id="force_hidden" value="12">');
      assert.equal(payload.sheetValues, '{"niveau":3}');
      assert.equal(
        payload.widgets,
        '[{"id":"w1","name":"PV","type":"jauge","low":0,"up":10,"value":8}]'
      );
    });

    it('inclut catId/assignedUserId/statut pour le MJ', () => {
      const data = {
        ...emptyCharacterFormData(null),
        name: 'Kaelen',
        catId: 3,
        assignedUserId: 5,
        statut: 1,
      };
      const payload = buildUpdateCharacterPayload(data, true);
      assert.equal(payload.catId, 3);
      assert.equal(payload.assignedUserId, 5);
      assert.equal(payload.statut, 1);
    });
  });

  describe('buildCreateCharacterPayload', () => {
    it('inclut tous les champs y compris ceux du MJ', () => {
      const data = {
        ...emptyCharacterFormData(null),
        name: '  Kaelen  ',
        concept: 'Guerrier',
        avatar: '/files/a.png',
        catId: 3,
        assignedUserId: 5,
        statut: 1,
        publicDescription: '<p>Public</p>',
        privateDescription: '<p>Secret</p>',
        technical: '<p>FOR 12</p>',
        persoFields: { force: '12' },
        widgets: [],
      };
      const payload = buildCreateCharacterPayload(data);
      assert.equal(payload.name, 'Kaelen');
      assert.equal(payload.catId, 3);
      assert.equal(payload.assignedUserId, 5);
      assert.equal(payload.statut, 1);
      assert.equal(payload.publicDescription, '<p>Public</p>');
      assert.equal(payload.privateDescription, '<p>Secret</p>');
      assert.equal(payload.technical, '<p>FOR 12</p>');
      assert.equal(payload.persoFields, '<input type="hidden" id="force_hidden" value="12">');
      assert.equal(payload.widgets, '[]');
      // Comportement historique préservé : pas de sheetValues à la création
      assert.equal(payload.sheetValues, undefined);
    });
  });
});
