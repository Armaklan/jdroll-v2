import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { FastifyInstance } from 'fastify';
import { CardGameController, CARD_GAMES_FEATURE } from './card-game.controller.js';
import {
  CampaignNotFoundError,
  CardGameConflictError,
  CardGameNotFoundError,
  CardNotInHandError,
  EmptyDeckError,
  ForbiddenError,
  TopicNotFoundError,
  ValidationError,
} from '../errors/domain.errors.js';
import type { CardGameView } from '../types/card-game.js';
import type { ForumPost } from '../types/index.js';

const fakeView: CardGameView = {
  id: 1,
  name: 'Réserve test',
  campaignId: 10,
  deckType: '32',
  settings: {
    playersHandEnabled: true,
    playersHandPublic: false,
    mjHandEnabled: true,
    mjHandPublic: false,
  },
  customCards: [],
  deckCount: 32,
  discardCount: 0,
  hands: [],
  recentPlays: [],
  canManage: true,
  ownHandEnabled: true,
};

const fakeCard = { id: 'c1', label: 'Carte 1', imageUrl: null };

const fakePost: ForumPost = {
  id: 50,
  topicId: 100,
  content: '<div>post</div>',
  createDate: '2026-01-01 10:00:00',
  editor: 0,
  user: { id: 0, username: 'Système', avatar: '', profil: 0 },
  perso: null,
  isRead: true,
};

interface Harness {
  app: FastifyInstance;
  calls: Record<string, unknown[]>;
  featureNames: string[];
}

async function createHarness(
  overrides: {
    featureEnabled?: boolean;
    getCardGameView?: (...args: any[]) => any;
    configure?: (...args: any[]) => any;
    draw?: (...args: any[]) => any;
    play?: (...args: any[]) => any;
    discard?: (...args: any[]) => any;
    shuffle?: (...args: any[]) => any;
  } = {}
): Promise<Harness> {
  const app = Fastify();
  const calls: Record<string, unknown[]> = {};
  const featureNames: string[] = [];
  const record = (name: string, implementation: (...args: any[]) => any) =>
    async (...args: any[]) => {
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

  const featureFlip = {
    isEnabled: async (name: string) => {
      featureNames.push(name);
      return overrides.featureEnabled ?? true;
    },
  };
  const queries = {
    getCardGameView: record('getCardGameView', overrides.getCardGameView || returning(null)),
  };
  const configure = { execute: record('configure', overrides.configure || returning({ configured: true })) };
  const draw = { execute: record('draw', overrides.draw || returning({ card: fakeCard, post: null })) };
  const play = { execute: record('play', overrides.play || returning({ card: fakeCard, post: fakePost })) };
  const discard = { execute: record('discard', overrides.discard || returning({ card: fakeCard, post: null })) };
  const shuffle = { execute: record('shuffle', overrides.shuffle || returning({ card: null, post: null })) };

  const controller = new CardGameController(
    queries as any,
    configure as any,
    draw as any,
    play as any,
    discard as any,
    shuffle as any,
    featureFlip as any
  );
  controller.registerRoutes(app);
  await app.ready();
  return { app, calls, featureNames };
}

const auth = { authorization: 'Bearer test' };
const validConfigureBody = {
  deckType: '32',
  playersHandEnabled: true,
  playersHandPublic: false,
  mjHandEnabled: true,
  mjHandPublic: false,
};

describe('CardGameController', () => {
  it('exige une authentification sur toutes les routes', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const urls: Array<[string, string]> = [
      ['GET', '/api/campaigns/10/card-game'],
      ['PUT', '/api/campaigns/10/card-game'],
      ['POST', '/api/campaigns/10/card-game/draw'],
      ['POST', '/api/campaigns/10/card-game/play'],
      ['POST', '/api/campaigns/10/card-game/discard'],
      ['POST', '/api/campaigns/10/card-game/shuffle-discard'],
    ];
    for (const [method, url] of urls) {
      const response = await app.inject({ method: method as any, url });
      assert.equal(response.statusCode, 401, `${method} ${url} doit exiger une authentification`);
    }
    assert.equal(calls.getCardGameView, undefined);
    assert.equal(calls.draw, undefined);
  });

  it('refuse toutes les routes avec 403 quand le feature flip card-games est inactif', async (t) => {
    const { app, calls, featureNames } = await createHarness({ featureEnabled: false });
    t.after(() => app.close());

    const responses = await Promise.all([
      app.inject({ method: 'GET', url: '/api/campaigns/10/card-game', headers: auth }),
      app.inject({ method: 'PUT', url: '/api/campaigns/10/card-game', headers: auth, payload: validConfigureBody }),
      app.inject({ method: 'POST', url: '/api/campaigns/10/card-game/draw', headers: auth, payload: {} }),
      app.inject({ method: 'POST', url: '/api/campaigns/10/card-game/play', headers: auth, payload: {} }),
      app.inject({ method: 'POST', url: '/api/campaigns/10/card-game/discard', headers: auth, payload: { cardId: 'c1' } }),
      app.inject({ method: 'POST', url: '/api/campaigns/10/card-game/shuffle-discard', headers: auth, payload: {} }),
    ]);

    for (const response of responses) {
      assert.equal(response.statusCode, 403);
    }
    assert.ok(featureNames.length > 0);
    assert.ok(featureNames.every((name) => name === CARD_GAMES_FEATURE));
    assert.equal(CARD_GAMES_FEATURE, 'card-games');
    assert.equal(calls.getCardGameView, undefined);
    assert.equal(calls.configure, undefined);
    assert.equal(calls.draw, undefined);
    assert.equal(calls.play, undefined);
    assert.equal(calls.discard, undefined);
    assert.equal(calls.shuffle, undefined);
  });

  it('GET retourne la vue du jeu avec l utilisateur du JWT', async (t) => {
    const { app, calls } = await createHarness({
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const response = await app.inject({
      method: 'GET',
      url: '/api/campaigns/10/card-game',
      headers: { ...auth, 'x-test-user': '7', 'x-test-profil': '2' },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: fakeView });
    assert.deepEqual(calls.getCardGameView, [10, 7, 2]);
  });

  it('GET retourne game null quand le jeu n est pas configuré', async (t) => {
    const { app } = await createHarness({ getCardGameView: async () => null });
    t.after(() => app.close());

    const response = await app.inject({ method: 'GET', url: '/api/campaigns/10/card-game', headers: auth });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: null });
  });

  it('GET rejette un campaignId invalide', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const response = await app.inject({ method: 'GET', url: '/api/campaigns/abc/card-game', headers: auth });

    assert.equal(response.statusCode, 400);
    assert.equal(calls.getCardGameView, undefined);
  });

  it('PUT valide le corps et transmet le DTO avec l utilisateur du JWT, jamais celui du body', async (t) => {
    const { app, calls } = await createHarness({
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const response = await app.inject({
      method: 'PUT',
      url: '/api/campaigns/10/card-game',
      headers: { ...auth, 'x-test-user': '7' },
      payload: {
        ...validConfigureBody,
        userId: 999,
        deckType: 'custom',
        customCards: [{ label: 'Carte A', imageUrl: 'https://example.com/a.png' }],
      },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: fakeView });
    assert.deepEqual(calls.configure, [
      {
        campaignId: 10,
        userId: 7,
        userProfil: 0,
        deckType: 'custom',
        customCards: [{ label: 'Carte A', imageUrl: 'https://example.com/a.png' }],
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: true,
        mjHandPublic: false,
      },
    ]);
  });

  it('PUT rejette les corps invalides', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    const invalidBodies = [
      { ...validConfigureBody, deckType: undefined },
      { ...validConfigureBody, deckType: '52' },
      { ...validConfigureBody, playersHandEnabled: 'oui' },
      { ...validConfigureBody, mjHandPublic: undefined },
      { ...validConfigureBody, deckType: 'custom', customCards: [{ label: '', imageUrl: 'https://example.com/a.png' }] },
      { ...validConfigureBody, deckType: 'custom', customCards: [{ label: 'A', imageUrl: '' }] },
      { ...validConfigureBody, deckType: 'custom', customCards: [{ label: 'A', imageUrl: 'x' }] },
      { ...validConfigureBody, deckType: 'custom', customCards: [{ label: 'A', imageUrl: 'javascript:alert(1)' }] },
      { ...validConfigureBody, deckType: 'custom', customCards: [{ label: 'A', imageUrl: '/files/../secret.png' }] },
      { ...validConfigureBody, deckType: 'custom', customCards: [{ label: 'A', imageUrl: 'data:image/png;base64,xxx' }] },
      {
        ...validConfigureBody,
        deckType: 'custom',
        customCards: Array.from({ length: 201 }, (_, i) => ({ label: `C${i}`, imageUrl: 'https://example.com/a.png' })),
      },
    ];

    for (const payload of invalidBodies) {
      const response = await app.inject({
        method: 'PUT',
        url: '/api/campaigns/10/card-game',
        headers: auth,
        payload: JSON.parse(JSON.stringify(payload)),
      });
      assert.equal(response.statusCode, 400, `corps invalide accepté : ${JSON.stringify(payload)}`);
    }
    assert.equal(calls.configure, undefined);
  });

  it("PUT accepte une URL relative d'upload /files/ valide pour une image custom", async (t) => {
    const { app, calls } = await createHarness({
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const response = await app.inject({
      method: 'PUT',
      url: '/api/campaigns/10/card-game',
      headers: auth,
      payload: {
        ...validConfigureBody,
        deckType: 'custom',
        customCards: [{ label: 'Carte A', imageUrl: '/files/uploads/carte-a.png' }],
      },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual((calls.configure as any[])[0].customCards, [
      { label: 'Carte A', imageUrl: '/files/uploads/carte-a.png' },
    ]);
  });

  it('PUT avec deckType null supprime le jeu et retourne game null', async (t) => {
    const { app, calls } = await createHarness({
      configure: async () => ({ configured: false }),
      getCardGameView: async () => null,
    });
    t.after(() => app.close());

    const response = await app.inject({
      method: 'PUT',
      url: '/api/campaigns/10/card-game',
      headers: auth,
      payload: { ...validConfigureBody, deckType: null },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: null });
    assert.deepEqual((calls.configure as any[])[0].deckType, null);
  });

  it('POST draw transmet topicId optionnel et retourne game, card et post', async (t) => {
    const { app, calls } = await createHarness({
      draw: async () => ({ card: fakeCard, post: fakePost }),
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const withTopic = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/draw',
      headers: { ...auth, 'x-test-user': '7' },
      payload: { topicId: 100 },
    });
    assert.equal(withTopic.statusCode, 200);
    assert.deepEqual(withTopic.json(), { game: fakeView, card: fakeCard, post: fakePost });
    assert.deepEqual(calls.draw, [{ campaignId: 10, userId: 7, topicId: 100 }]);

    const withoutBody = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/draw',
      headers: { ...auth, 'x-test-user': '7' },
    });
    assert.equal(withoutBody.statusCode, 200);
    assert.deepEqual(calls.draw, [{ campaignId: 10, userId: 7, topicId: undefined }]);

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/draw',
      headers: auth,
      payload: { topicId: 'abc' },
    });
    assert.equal(invalid.statusCode, 400);
  });

  it('POST play transmet cardId, targetUserId et topicId optionnels', async (t) => {
    const { app, calls } = await createHarness({
      play: async () => ({ card: fakeCard, post: fakePost }),
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const response = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/play',
      headers: { ...auth, 'x-test-user': '7' },
      payload: { cardId: 'c1', targetUserId: 3, topicId: 100 },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: fakeView, card: fakeCard, post: fakePost });
    assert.deepEqual(calls.play, [
      { campaignId: 10, userId: 7, cardId: 'c1', targetUserId: 3, topicId: 100 },
    ]);

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/play',
      headers: auth,
      payload: { targetUserId: 'abc' },
    });
    assert.equal(invalid.statusCode, 400);
  });

  it('POST discard exige cardId et retourne post null', async (t) => {
    const { app, calls } = await createHarness({
      discard: async () => ({ card: fakeCard, post: null }),
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const missing = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/discard',
      headers: auth,
      payload: {},
    });
    assert.equal(missing.statusCode, 400);

    const response = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/discard',
      headers: { ...auth, 'x-test-user': '7' },
      payload: { cardId: 'c1', targetUserId: 3 },
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: fakeView, card: fakeCard, post: null });
    assert.deepEqual(calls.discard, [{ campaignId: 10, userId: 7, cardId: 'c1', targetUserId: 3 }]);
  });

  it('POST shuffle-discard accepte un corps vide et retourne card/post null', async (t) => {
    const { app, calls } = await createHarness({
      shuffle: async () => ({ card: null, post: null }),
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());

    const response = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/shuffle-discard',
      headers: { ...auth, 'x-test-user': '7' },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { game: fakeView, card: null, post: null });
    assert.deepEqual(calls.shuffle, [{ campaignId: 10, userId: 7 }]);
  });

  it('mappe les erreurs de domaine en codes HTTP adequats', async (t) => {
    const { app } = await createHarness({
      getCardGameView: async () => {
        throw new ForbiddenError('Non membre');
      },
      configure: async () => {
        throw new CampaignNotFoundError('Campagne introuvable');
      },
      draw: async () => {
        throw new CardGameNotFoundError();
      },
      play: async () => {
        throw new TopicNotFoundError();
      },
      discard: async () => {
        throw new CardNotInHandError();
      },
      shuffle: async () => {
        throw new CardGameConflictError();
      },
    });
    t.after(() => app.close());

    const forbidden = await app.inject({ method: 'GET', url: '/api/campaigns/10/card-game', headers: auth });
    const notFoundCampaign = await app.inject({
      method: 'PUT',
      url: '/api/campaigns/10/card-game',
      headers: auth,
      payload: validConfigureBody,
    });
    const notFoundGame = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/draw',
      headers: auth,
      payload: {},
    });
    const notFoundTopic = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/play',
      headers: auth,
      payload: {},
    });
    const badRequest = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/discard',
      headers: auth,
      payload: { cardId: 'c1' },
    });
    const conflict = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/shuffle-discard',
      headers: auth,
      payload: {},
    });

    assert.equal(forbidden.statusCode, 403);
    assert.equal(notFoundCampaign.statusCode, 404);
    assert.equal(notFoundGame.statusCode, 404);
    assert.equal(notFoundTopic.statusCode, 404);
    assert.equal(badRequest.statusCode, 400);
    assert.equal(conflict.statusCode, 409);
  });

  it('mappe EmptyDeckError et ValidationError en 400 avec le message metier', async (t) => {
    const { app } = await createHarness({
      draw: async () => {
        throw new EmptyDeckError();
      },
      play: async () => {
        throw new ValidationError('La carte à jouer est requise');
      },
    });
    t.after(() => app.close());

    const emptyDeck = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/draw',
      headers: auth,
      payload: {},
    });
    assert.equal(emptyDeck.statusCode, 400);
    assert.match(emptyDeck.json().error, /mélanger la défausse/);

    const validation = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/card-game/play',
      headers: auth,
      payload: {},
    });
    assert.equal(validation.statusCode, 400);
    assert.equal(validation.json().error, 'La carte à jouer est requise');
  });
});

describe('CardGameController — decks multiples', () => {
  it('PUT transmet une liste de decks sans prendre l utilisateur dans le body', async (t) => {
    const { app, calls } = await createHarness({
      configure: async () => ({ configured: true }),
      getCardGameView: async () => fakeView,
    });
    t.after(() => app.close());
    const decks = [{
      id: 4,
      name: 'Réserve MJ',
      deckType: '32',
      handEnabled: true,
      isPrivate: true,
      allowedUserIds: [7],
      discardEnabled: false,
    }];

    const response = await app.inject({
      method: 'PUT',
      url: '/api/campaigns/10/card-game',
      headers: { ...auth, 'x-test-user': '7' },
      payload: { decks, userId: 999 },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls.configure, [{
      campaignId: 10,
      userId: 7,
      userProfil: 0,
      decks,
    }]);
  });

  it('PUT rejette un nom de deck vide ou trop long', async (t) => {
    const { app, calls } = await createHarness();
    t.after(() => app.close());

    for (const name of ['   ', 'x'.repeat(81)]) {
      const response = await app.inject({
        method: 'PUT',
        url: '/api/campaigns/10/card-game',
        headers: auth,
        payload: { decks: [{ deckType: '32', name, handEnabled: true }] },
      });
      assert.equal(response.statusCode, 400);
    }
    assert.equal(calls.configure, undefined);
  });

  it('transmet deckId aux quatre actions qui ciblent un deck', async (t) => {
    const { app, calls } = await createHarness({
      getCardGameView: async () => fakeView,
      draw: async () => ({ card: fakeCard, post: null }),
      play: async () => ({ card: fakeCard, post: null }),
      discard: async () => ({ card: fakeCard, post: null }),
      shuffle: async () => ({ card: null, post: null }),
    });
    t.after(() => app.close());

    const draw = await app.inject({
      method: 'POST', url: '/api/campaigns/10/card-game/draw', headers: auth, payload: { deckId: 4 },
    });
    const play = await app.inject({
      method: 'POST', url: '/api/campaigns/10/card-game/play', headers: auth, payload: { deckId: 4, cardId: 'c1' },
    });
    const discard = await app.inject({
      method: 'POST', url: '/api/campaigns/10/card-game/discard', headers: auth, payload: { deckId: 4, cardId: 'c1' },
    });
    const shuffle = await app.inject({
      method: 'POST', url: '/api/campaigns/10/card-game/shuffle-discard', headers: auth, payload: { deckId: 4 },
    });

    assert.ok([draw, play, discard, shuffle].every((response) => response.statusCode === 200));
    assert.equal((calls.draw as any[])[0].deckId, 4);
    assert.equal((calls.play as any[])[0].deckId, 4);
    assert.equal((calls.play as any[])[0].cardId, 'c1');
    assert.equal((calls.discard as any[])[0].deckId, 4);
    assert.equal((calls.discard as any[])[0].cardId, 'c1');
    assert.deepEqual(calls.shuffle, [{ campaignId: 10, userId: 7, deckId: 4 }]);
  });
});
