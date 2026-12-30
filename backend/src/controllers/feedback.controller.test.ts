import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { FastifyInstance } from 'fastify';
import { FeedbackController } from './feedback.controller.js';
import { makeComment, makeFeedback } from '../../test/helpers/in-memory-feedback.repository.js';
import {
  FeedbackAlreadyVotedError,
  FeedbackNotFoundError,
  ForbiddenError,
} from '../errors/domain.errors.js';

interface Harness {
  app: FastifyInstance;
  calls: Record<string, unknown[]>;
}

async function createHarness(overrides: Record<string, (...args: any[]) => any> = {}): Promise<Harness> {
  const app = Fastify();
  const calls: Record<string, unknown[]> = {};
  const record = (name: string, implementation: (...args: any[]) => any) => async (...args: any[]) => {
    calls[name] = args;
    return implementation(...args);
  };
  const returning = (result: any) => async () => {
    if (result instanceof Error) throw result;
    return result;
  };

  app.decorate('authenticate', async (request, reply) => {
    if (request.headers.authorization !== 'Bearer test') {
      return reply.status(401).send({ error: 'Unauthorized' });
    }
    (request as any).user = {
      id: Number(request.headers['x-test-user'] || 7),
      profil: Number(request.headers['x-test-profil'] || 0),
      username: 'test',
      mail: 'test@example.com',
    };
  });

  const feedback = makeFeedback({ id: 1 });
  const queries = {
    listFeedbacks: record('listFeedbacks', overrides.listFeedbacks || returning([])),
    getFeedback: record('getFeedback', overrides.getFeedback || returning(feedback)),
    getComments: record('getComments', overrides.getComments || returning([])),
    listTags: record('listTags', overrides.listTags || returning([])),
  };
  const create = { execute: record('create', overrides.create || returning(feedback)) };
  const update = { execute: record('update', overrides.update || returning(feedback)) };
  const vote = { execute: record('vote', overrides.vote || returning(feedback)) };
  const status = { execute: record('status', overrides.status || returning(feedback)) };
  const quickTags = { execute: record('quickTags', overrides.quickTags || returning([])) };
  const comment = { execute: record('createComment', overrides.createComment || returning(makeComment({ id: 1 }))) };

  const controller = new FeedbackController(
    queries as any,
    create as any,
    update as any,
    vote as any,
    status as any,
    quickTags as any,
    comment as any
  );
  controller.registerRoutes(app);
  await app.ready();
  return { app, calls };
}

const auth = { authorization: 'Bearer test' };

describe('FeedbackController', () => {
  it('exige une authentification pour lire la liste', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const response = await app.inject({ method: 'GET', url: '/api/feedback' });

    assert.equal(response.statusCode, 401);
    assert.equal(calls.listFeedbacks, undefined);
  });

  it('transmet la recherche, les tags et le tri à la query avec l’utilisateur du JWT', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const response = await app.inject({
      method: 'GET',
      url: '/api/feedback?search=clavier&tags=2,3&sort=votes',
      headers: auth,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls.listFeedbacks, [
      7,
      { search: 'clavier', tagIds: [2, 3], sort: 'votes', includeClosed: false },
    ]);
  });

  it('transmet le filtre des feedbacks clôturés et refuse une valeur invalide', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const response = await app.inject({
      method: 'GET',
      url: '/api/feedback?includeClosed=true',
      headers: auth,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls.listFeedbacks, [
      7,
      { search: '', tagIds: [], sort: 'recent', includeClosed: true },
    ]);
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/feedback?includeClosed=yes', headers: auth })).statusCode,
      400
    );
  });

  it('rejette un tri ou une liste de tags invalide', async (t) => {
    const { app } = await createHarness();
    t.after(() => app.close());

    assert.equal((await app.inject({ method: 'GET', url: '/api/feedback?sort=title', headers: auth })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/api/feedback?tags=1,abc', headers: auth })).statusCode, 400);
  });

  it('crée avec l’identifiant du JWT et jamais celui du corps', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const response = await app.inject({
      method: 'POST',
      url: '/api/feedback',
      headers: auth,
      payload: { userId: 999, title: 'Titre', description: '<p>Texte</p>', tags: ['Bugs'] },
    });

    assert.equal(response.statusCode, 201);
    assert.deepEqual(calls.create, [{ userId: 7, title: 'Titre', description: '<p>Texte</p>', tags: ['Bugs'] }]);
  });

  it('mappe les erreurs métier en 403, 404 et 409', async (t) => {
    const { app } = await createHarness({
      update: async () => { throw new ForbiddenError('Admin uniquement'); },
      getFeedback: async () => { throw new FeedbackNotFoundError('Introuvable'); },
      vote: async () => { throw new FeedbackAlreadyVotedError('Déjà voté'); },
    });
    t.after(() => app.close());

    const forbidden = await app.inject({
      method: 'PUT', url: '/api/feedback/1', headers: auth,
      payload: { title: 'Titre', description: '<p>Texte</p>', tags: ['Bugs'] },
    });
    const missing = await app.inject({ method: 'GET', url: '/api/feedback/999', headers: auth });
    const duplicate = await app.inject({ method: 'POST', url: '/api/feedback/1/vote', headers: auth });

    assert.equal(forbidden.statusCode, 403);
    assert.equal(missing.statusCode, 404);
    assert.equal(duplicate.statusCode, 409);
  });

  it('valide et transmet le changement de statut administrateur', async (t) => {
    const { app, calls } = await createHarness({
      status: async () => makeFeedback({ id: 1, status: 'planifie' }),
    });
    t.after(() => app.close());

    const invalid = await app.inject({
      method: 'PATCH', url: '/api/feedback/1/status', headers: auth, payload: { status: 'archive' },
    });
    const response = await app.inject({
      method: 'PATCH', url: '/api/feedback/1/status',
      headers: { ...auth, 'x-test-profil': '2' }, payload: { status: 'planifie' },
    });

    assert.equal(invalid.statusCode, 400);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls.status, [{ id: 1, requesterId: 7, requesterProfil: 2, status: 'planifie' }]);
  });

  it('permet à l’admin de remplacer les tags rapides et valide les identifiants', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const invalid = await app.inject({
      method: 'PUT', url: '/api/feedback/tags/quick-access', headers: auth, payload: { tagIds: [1, -2] },
    });
    const response = await app.inject({
      method: 'PUT', url: '/api/feedback/tags/quick-access',
      headers: { ...auth, 'x-test-profil': '2' }, payload: { tagIds: [1, 3] },
    });

    assert.equal(invalid.statusCode, 400);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls.quickTags, [{ requesterProfil: 2, tagIds: [1, 3] }]);
  });

  it('liste et crée les commentaires avec l’utilisateur du JWT', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const list = await app.inject({ method: 'GET', url: '/api/feedback/1/comments', headers: auth });
    const invalid = await app.inject({
      method: 'POST', url: '/api/feedback/1/comments', headers: auth, payload: { content: '' },
    });
    const created = await app.inject({
      method: 'POST', url: '/api/feedback/1/comments', headers: auth,
      payload: { userId: 999, content: '<p>Commentaire</p>' },
    });
    const anonymous = await app.inject({
      method: 'POST', url: '/api/feedback/1/comments', payload: { content: '<p>Anonyme</p>' },
    });

    assert.equal(list.statusCode, 200);
    assert.deepEqual(calls.getComments, [1, 7]);
    assert.equal(invalid.statusCode, 400);
    assert.equal(created.statusCode, 201);
    assert.deepEqual(calls.createComment, [{ feedbackId: 1, userId: 7, content: '<p>Commentaire</p>' }]);
    assert.equal(anonymous.statusCode, 401);
  });
});
