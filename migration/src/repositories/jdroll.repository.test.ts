import assert from 'node:assert/strict';
import { test } from 'node:test';
import { targetPool } from '../db/mysql.js';
import { MysqlJdrollTarget } from './jdroll.repository.js';

interface RecordedQuery {
  sql: string;
  params: any[];
}

async function withFakeConnection(
  run: (queries: RecordedQuery[]) => Promise<void>
): Promise<void> {
  const originalGetConnection = targetPool.getConnection;
  const queries: RecordedQuery[] = [];
  const connection = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql: string, params: any[] = []) => {
      queries.push({ sql, params });
      if (sql.includes('INSERT INTO topics')) {
        return [{ insertId: 42 }];
      }
      return [[]];
    },
  };
  (targetPool as any).getConnection = async () => connection;
  try {
    await run(queries);
  } finally {
    (targetPool as any).getConnection = originalGetConnection;
  }
}

test('createTopicWithMapping écrit un topic privé et déduplique ses lecteurs can_read', async () => {
  await withFakeConnection(async (queries) => {
    const target = new MysqlJdrollTarget();
    await target.createTopicWithMapping('theme:100', {
      sectionId: 7,
      title: 'Topic privé',
      isClosed: false,
      ordre: 1,
      isPrivate: true,
      canReadUserIds: [500, 500, 600],
    });

    const topicQuery = queries.find((q) => q.sql.includes('INSERT INTO topics'));
    assert.ok(topicQuery);
    assert.deepEqual(topicQuery.params, [7, 'Topic privé', 1, 0, 1]);

    const canReadQuery = queries.find((q) => q.sql.includes('INSERT INTO can_read'));
    assert.ok(canReadQuery);
    assert.deepEqual(canReadQuery.params, [500, 42, 600, 42]);
  });
});

test('createTopicWithMapping laisse un topic public sans ligne can_read', async () => {
  await withFakeConnection(async (queries) => {
    const target = new MysqlJdrollTarget();
    await target.createTopicWithMapping('theme:100', {
      sectionId: 7,
      title: 'Topic public',
      isClosed: false,
      ordre: 1,
      isPrivate: false,
      canReadUserIds: [500],
    });

    const topicQuery = queries.find((q) => q.sql.includes('INSERT INTO topics'));
    assert.ok(topicQuery);
    assert.deepEqual(topicQuery.params, [7, 'Topic public', 0, 0, 1]);
    assert.equal(queries.some((q) => q.sql.includes('INSERT INTO can_read')), false);
  });
});

test('deleteCampaignMigration supprime les droits can_read avant les topics', async () => {
  await withFakeConnection(async (queries) => {
    const target = new MysqlJdrollTarget();
    await target.deleteCampaignMigration(1002, ['theme:100']);

    const canReadIndex = queries.findIndex((q) => q.sql.includes('DELETE FROM can_read'));
    const topicIndex = queries.findIndex((q) => q.sql.includes('DELETE t FROM topics'));
    assert.ok(canReadIndex >= 0);
    assert.ok(topicIndex >= 0);
    assert.ok(canReadIndex < topicIndex);
  });
});
