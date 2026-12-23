import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourcePool } from '../db/mysql.js';
import { MysqlEspritJdrSource } from './espritjdr.repository.js';

test('getEspaces lit la valeur acces_restreint', async () => {
  const originalQuery = sourcePool.query;
  const calls: { sql: string; params: any[] }[] = [];
  (sourcePool as any).query = async (sql: string, params: any[] = []) => {
    calls.push({ sql, params });
    return [[
      {
        ID: 1,
        campagne_ID: 1356,
        libelle: 'Espace privé',
        type: 1,
        acces_restreint: 1,
        ordre: 2,
      },
      {
        ID: 2,
        campagne_ID: 1356,
        libelle: 'Espace public',
        type: 2,
        acces_restreint: 0,
        ordre: 3,
      },
    ]];
  };

  try {
    const source = new MysqlEspritJdrSource();
    const result = await source.getEspaces(1356);

    assert.deepEqual(result, [
      {
        id: 1,
        campagneId: 1356,
        libelle: 'Espace privé',
        type: 1,
        accesRestreint: true,
        ordre: 2,
      },
      {
        id: 2,
        campagneId: 1356,
        libelle: 'Espace public',
        type: 2,
        accesRestreint: false,
        ordre: 3,
      },
    ]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, [1356]);
    assert.ok(calls[0].sql.includes('acces_restreint'));
  } finally {
    (sourcePool as any).query = originalQuery;
  }
});

test('getAccessRights lit les quatre niveaux de droits pour la campagne', async () => {
  const originalQuery = sourcePool.query;
  const calls: { sql: string; params: any[] }[] = [];
  (sourcePool as any).query = async (sql: string, params: any[] = []) => {
    calls.push({ sql, params });
    return [[
      { source_level: 'espace', entity_id: 1, intervenant_ID: 10 },
      { source_level: 'section', entity_id: 2, intervenant_ID: 11 },
      { source_level: 'groupe', entity_id: 3, intervenant_ID: 12 },
      { source_level: 'theme', entity_id: 4, intervenant_ID: 13 },
    ]];
  };

  try {
    const source = new MysqlEspritJdrSource();
    const result = await source.getAccessRights(1356);

    assert.deepEqual(result, [
      { level: 'espace', entityId: 1, intervenantId: 10 },
      { level: 'section', entityId: 2, intervenantId: 11 },
      { level: 'groupe', entityId: 3, intervenantId: 12 },
      { level: 'theme', entityId: 4, intervenantId: 13 },
    ]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, [1356, 1356, 1356, 1356]);
    for (const table of ['droits_espace', 'droits_section', 'droits_groupe', 'droits_theme']) {
      assert.ok(calls[0].sql.includes(table), table);
    }
  } finally {
    (sourcePool as any).query = originalQuery;
  }
});
