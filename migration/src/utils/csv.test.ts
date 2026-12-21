import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCampaignIdsFromCsv } from './csv.js';

test('parseCampaignIdsFromCsv - parse un csv avec header id_espritjdr et plusieurs ids', () => {
  const content = 'id_espritjdr\n165\n220\n897\n1073\n1360\n1514\n1537\n';
  const ids = parseCampaignIdsFromCsv(content);
  assert.deepEqual(ids, [165, 220, 897, 1073, 1360, 1514, 1537]);
});

test('parseCampaignIdsFromCsv - ignore les lignes vides', () => {
  const content = 'id_espritjdr\n165\n\n220\n\n\n897\n';
  const ids = parseCampaignIdsFromCsv(content);
  assert.deepEqual(ids, [165, 220, 897]);
});

test('parseCampaignIdsFromCsv - supporte les fins de ligne Windows CRLF', () => {
  const content = 'id_espritjdr\r\n165\r\n220\r\n';
  const ids = parseCampaignIdsFromCsv(content);
  assert.deepEqual(ids, [165, 220]);
});

test('parseCampaignIdsFromCsv - trim les espaces autour des ids', () => {
  const content = 'id_espritjdr\n  165  \n\t220\t\n';
  const ids = parseCampaignIdsFromCsv(content);
  assert.deepEqual(ids, [165, 220]);
});

test('parseCampaignIdsFromCsv - supporte un séparateur point-virgule (une seule colonne)', () => {
  const content = 'id_espritjdr\n165;\n220;\n';
  const ids = parseCampaignIdsFromCsv(content);
  assert.deepEqual(ids, [165, 220]);
});

test('parseCampaignIdsFromCsv - throw si le header id_espritjdr est absent', () => {
  const content = 'wrong_header\n165\n220\n';
  assert.throws(() => parseCampaignIdsFromCsv(content), /id_espritjdr/);
});

test('parseCampaignIdsFromCsv - throw si un id est invalide (non numérique)', () => {
  const content = 'id_espritjdr\n165\nabc\n220\n';
  assert.throws(() => parseCampaignIdsFromCsv(content), /abc/);
});

test('parseCampaignIdsFromCsv - throw si un id est négatif ou zéro', () => {
  const content = 'id_espritjdr\n165\n-5\n';
  assert.throws(() => parseCampaignIdsFromCsv(content), /-5/);
});

test('parseCampaignIdsFromCsv - throw si le fichier est vide', () => {
  assert.throws(() => parseCampaignIdsFromCsv(''), /vide|empty/i);
});

test('parseCampaignIdsFromCsv - throw si aucun id dans le fichier', () => {
  const content = 'id_espritjdr\n';
  assert.throws(() => parseCampaignIdsFromCsv(content), /aucun|no id|empty/i);
});
