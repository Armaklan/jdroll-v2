import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../db/mysql.js';
import { MysqlForumRepository } from './forum.repository.js';

async function captureQueries(
  run: () => Promise<unknown>,
  firstResult: unknown[] = []
): Promise<string[]> {
  const originalQuery = pool.query;
  const statements: string[] = [];
  let call = 0;

  (pool as any).query = async (sql: string) => {
    statements.push(sql);
    return [call++ === 0 ? firstResult : []];
  };

  try {
    await run();
  } finally {
    (pool as any).query = originalQuery;
  }

  return statements;
}

describe('MysqlForumRepository — accès aux sujets privés de campagne', () => {
  it('filtre les listes de sujets sur la participation ou l observation active', async () => {
    const repository = new MysqlForumRepository();
    const statements = await captureQueries(
      () => repository.findSectionsByCampaignId(1, 2),
      [{ id: 10, campagneId: 1, title: 'Section', ordre: 1, defaultCollapse: 0, banniere: '' }]
    );
    const topicsSql = statements.find((sql) => sql.includes('FROM topics t'));

    assert.ok(topicsSql);
    assert.match(topicsSql, /campagne_participant/);
    assert.match(topicsSql, /campagne_favoris/);
    assert.match(topicsSql, /cr\.user_id/);
  });

  it('filtre la recherche de sujets sur la participation ou l observation active', async () => {
    const repository = new MysqlForumRepository();
    const statements = await captureQueries(() => repository.searchCampaignTopics(1, '', 2));
    const searchSql = statements[0];

    assert.ok(searchSql);
    assert.match(searchSql, /campagne_participant/);
    assert.match(searchSql, /campagne_favoris/);
    assert.match(searchSql, /cr\.user_id/);
  });
});
