import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FeedbackQueries } from './feedback.queries.js';
import { InMemoryFeedbackRepository, makeComment, makeFeedback } from '../../test/helpers/in-memory-feedback.repository.js';
import { FeedbackNotFoundError } from '../errors/domain.errors.js';

describe('FeedbackQueries', () => {
  let repo: InMemoryFeedbackRepository;
  let queries: FeedbackQueries;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    queries = new FeedbackQueries(repo);
  });

  it('trie par défaut les feedbacks du plus récent au plus ancien, avec l’identifiant comme départage', async () => {
    repo.feedbacks = [
      makeFeedback({ id: 1, title: 'Ancien', createdAt: '2026-01-01 10:00:00' }),
      makeFeedback({ id: 2, title: 'Récent', createdAt: '2026-02-01 10:00:00' }),
      makeFeedback({ id: 3, title: 'Même date, id plus grand', createdAt: '2026-02-01 10:00:00' }),
    ];

    const result = await queries.listFeedbacks(7);

    assert.deepEqual(result.map((feedback) => feedback.id), [3, 2, 1]);
  });

  it('trie par nombre de votes puis par récence', async () => {
    repo.feedbacks = [
      makeFeedback({ id: 1, createdAt: '2026-01-01 10:00:00' }),
      makeFeedback({ id: 2, createdAt: '2026-03-01 10:00:00' }),
      makeFeedback({ id: 3, createdAt: '2026-02-01 10:00:00' }),
    ];
    repo.votes = [
      { feedbackId: 1, userId: 2 },
      { feedbackId: 1, userId: 3 },
      { feedbackId: 2, userId: 2 },
      { feedbackId: 3, userId: 4 },
      { feedbackId: 3, userId: 5 },
    ];

    const result = await queries.listFeedbacks(7, { sort: 'votes' });

    assert.deepEqual(result.map((feedback) => feedback.id), [3, 1, 2]);
    assert.deepEqual(result.map((feedback) => feedback.votesCount), [2, 2, 1]);
  });

  it('recherche plusieurs mots-clés sans tenir compte de la casse ou des accents dans le titre, le HTML et les tags', async () => {
    repo.feedbacks = [
      makeFeedback({
        id: 1,
        title: 'Correction Clavier',
        description: '<p>Problème de saisie</p>',
        tags: [{ id: 1, name: 'Bugs', isQuickAccess: true }],
      }),
      makeFeedback({
        id: 2,
        title: 'Autre demande',
        description: '<p>Description</p>',
        tags: [{ id: 2, name: 'Fonctionnalité', isQuickAccess: true }],
      }),
    ];

    assert.deepEqual((await queries.listFeedbacks(7, { search: 'clavier SAISIE' })).map((f) => f.id), [1]);
    assert.deepEqual((await queries.listFeedbacks(7, { search: 'fonctionnalite' })).map((f) => f.id), [2]);
    assert.deepEqual(await queries.listFeedbacks(7, { search: 'clavier absent' }), []);
  });

  it('recherche dans le texte rendu en décodant les entités HTML', async () => {
    repo.feedbacks = [
      makeFeedback({ id: 1, title: 'Legacy', description: '<p>Caf&eacute; &amp; crème</p>' }),
    ];

    const result = await queries.listFeedbacks(7, { search: 'café crème' });

    assert.deepEqual(result.map((feedback) => feedback.id), [1]);
  });

  it('filtre par un ou plusieurs tags (OU) et combine ce filtre avec la recherche', async () => {
    repo.feedbacks = [
      makeFeedback({ id: 1, title: 'Alpha', tags: [{ id: 1, name: 'Bugs', isQuickAccess: true }] }),
      makeFeedback({ id: 2, title: 'Beta', tags: [{ id: 2, name: 'Fonctionnalité', isQuickAccess: true }] }),
      makeFeedback({ id: 3, title: 'Gamma', tags: [{ id: 3, name: 'Petite demande', isQuickAccess: true }] }),
    ];

    assert.deepEqual((await queries.listFeedbacks(7, { tagIds: [1, 2] })).map((f) => f.id), [2, 1]);
    assert.deepEqual((await queries.listFeedbacks(7, { tagIds: [1, 2], search: 'alpha' })).map((f) => f.id), [1]);
    assert.deepEqual(await queries.listFeedbacks(7, { tagIds: [999] }), []);
  });

  it('masque les feedbacks clôturés par défaut et permet de les inclure', async () => {
    repo.feedbacks = [
      makeFeedback({ id: 1, title: 'Actif', createdAt: '2026-01-01 10:00:00' }),
      makeFeedback({ id: 2, title: 'Clôturé', status: 'cloture', createdAt: '2026-02-01 10:00:00' }),
    ];

    assert.deepEqual((await queries.listFeedbacks(7)).map((feedback) => feedback.id), [1]);
    assert.deepEqual(
      (await queries.listFeedbacks(7, { includeClosed: true })).map((feedback) => feedback.id),
      [2, 1]
    );
  });

  it('retourne le détail et signale un feedback inexistant', async () => {
    repo.feedbacks = [makeFeedback({ id: 1 })];

    assert.equal((await queries.getFeedback(1, 7)).id, 1);
    await assert.rejects(queries.getFeedback(999, 7), FeedbackNotFoundError);
  });

  it('retourne les commentaires du feedback du plus ancien au plus récent', async () => {
    repo.feedbacks = [makeFeedback({ id: 1 })];
    repo.comments = [
      makeComment({ id: 2, createdAt: '2026-01-03 10:00:00', content: '<p>Second</p>' }),
      makeComment({ id: 1, createdAt: '2026-01-02 10:00:00', content: '<p>Premier</p>' }),
      makeComment({ id: 3, feedbackId: 2, createdAt: '2026-01-01 10:00:00' }),
    ];

    const comments = await queries.getComments(1, 7);

    assert.deepEqual(comments.map((comment) => comment.id), [1, 2]);
  });

  it('refuse de lire les commentaires d’un feedback inexistant', async () => {
    await assert.rejects(queries.getComments(999, 7), FeedbackNotFoundError);
  });

  it('expose les tags et leurs accès rapides', async () => {
    const tags = await queries.listTags();
    assert.deepEqual(tags.slice(0, 3).map((tag) => tag.name), ['Bugs', 'Fonctionnalité', 'Petite demande']);
    assert.equal(tags.every((tag) => tag.isQuickAccess), true);
  });
});
