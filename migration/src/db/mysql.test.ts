import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixWindows1252InRow, fixWindows1252InRows } from '../db/mysql.js';

test('fixWindows1252InRow corrige les caractères C1 dans toutes les propriétés string', () => {
  const row = {
    ID: 123,
    nom: 'Capture_d\u0092écran',
    description: 'Texte avec \u0093guillemets\u0094 et \u0096tiret',
    image: 'http://x.net/Capture_d\u0092écran.png',
    count: 42,
    active: true,
    empty: null,
  };

  const fixed = fixWindows1252InRow(row);

  assert.equal(fixed.nom, 'Capture_d\u2019écran');
  assert.equal(fixed.description, 'Texte avec \u201Cguillemets\u201D et \u2013tiret');
  assert.equal(fixed.image, 'http://x.net/Capture_d\u2019écran.png');
  // Les non-string sont inchangés
  assert.equal(fixed.ID, 123);
  assert.equal(fixed.count, 42);
  assert.equal(fixed.active, true);
  assert.equal(fixed.empty, null);
});

test('fixWindows1252InRow préserve les objets sans caractères C1', () => {
  const row = { ID: 1, nom: 'Normal', valeur: 3.14 };
  const fixed = fixWindows1252InRow(row);
  assert.deepEqual(fixed, row);
});

test('fixWindows1252InRows corrige un tableau de lignes', () => {
  const rows = [
    { ID: 1, contenu: 'Capture_d\u0092écran_1.png' },
    { ID: 2, contenu: 'Capture_d\u0092écran_2.png' },
    { ID: 3, contenu: 'sans accent' },
  ];

  const fixed = fixWindows1252InRows(rows);

  assert.equal(fixed[0].contenu, 'Capture_d\u2019écran_1.png');
  assert.equal(fixed[1].contenu, 'Capture_d\u2019écran_2.png');
  assert.equal(fixed[2].contenu, 'sans accent');
});

test('fixWindows1252InRows gère un tableau vide', () => {
  assert.deepEqual(fixWindows1252InRows([]), []);
});
