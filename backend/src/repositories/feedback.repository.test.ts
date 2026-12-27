import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapFeedbackCommentRow, mapFeedbackRow, MysqlFeedbackRepository } from './feedback.repository.js';
import type { RawFeedbackCommentRow, RawFeedbackRow } from '../types/index.js';

describe('MysqlFeedbackRepository mapping', () => {
  it('mappe les colonnes SQL et normalise les compteurs et booléens numérique', () => {
    const row: RawFeedbackRow = {
      id: 4,
      title: 'Titre',
      content: '<p>HTML complet</p>',
      status: 'planifie',
      user_id: 2,
      create_date: '2026-01-02 03:04:05',
      author_username: 'testuser',
      author_avatar: null,
      author_profil: 0,
      vote_count: '12',
      has_voted: 1,
    };

    assert.deepEqual(mapFeedbackRow(row), {
      id: 4,
      title: 'Titre',
      description: '<p>HTML complet</p>',
      status: 'planifie',
      createdAt: '2026-01-02 03:04:05',
      authorId: 2,
      authorUsername: 'testuser',
      authorAvatar: '',
      authorProfil: 0,
      tags: [],
      votesCount: 12,
      hasVoted: true,
    });
  });

  it('mappe un commentaire avec son auteur et sa date sans réinterprétation UTC', () => {
    const row: RawFeedbackCommentRow = {
      id: 8,
      feedback_id: 4,
      content: '<p>Commentaire <strong>riche</strong></p>',
      user_id: 2,
      create_date: '2026-01-02 03:04:05',
      author_username: 'testuser',
      author_avatar: null,
      author_profil: 0,
    };

    assert.deepEqual(mapFeedbackCommentRow(row), {
      id: 8,
      feedbackId: 4,
      content: '<p>Commentaire <strong>riche</strong></p>',
      createdAt: '2026-01-02 03:04:05',
      authorId: 2,
      authorUsername: 'testuser',
      authorAvatar: '',
      authorProfil: 0,
    });
  });
});

describe('MysqlFeedbackRepository concurrence des tags', () => {
  it('récupère atomiquement l’identifiant d’un tag créé concurrently sans dépendre du snapshot', async () => {
    const repo = new MysqlFeedbackRepository();
    const calls: string[] = [];
    const connection = {
      execute: async (sql: string) => {
        calls.push(sql);
        if (sql.includes('ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)')) {
          return [{ insertId: 42 }];
        }
        if (sql.startsWith('INSERT IGNORE')) {
          return [{ insertId: 0 }];
        }
        // Simule une lecture dans un ancien snapshot REPEATABLE READ.
        return [[]];
      },
    };

    const ids = await (repo as any).resolveTagIds(connection, ['Tag concurrent']);

    assert.deepEqual(ids, [42]);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID\(id\)/);
  });
});
