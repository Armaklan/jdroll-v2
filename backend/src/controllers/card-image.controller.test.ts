import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { FastifyInstance } from 'fastify';
import { CardImageController } from './card-image.controller.js';

async function createApp(): Promise<FastifyInstance> {
  const app = Fastify();
  new CardImageController().registerRoutes(app);
  await app.ready();
  return app;
}

describe('CardImageController — route PUBLIQUE /api/card-images/:cardId', () => {
  it('sert un SVG image/svg+xml sans authentification ni feature flag', async (t) => {
    const app = await createApp();
    t.after(() => app.close());

    // Aucun header Authorization : la route doit rester publique pour que les
    // images des posts soient lisibles par tous.
    const response = await app.inject({ method: 'GET', url: '/api/card-images/hearts-ace' });

    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type'] ?? '', /image\/svg\+xml/);
    assert.match(response.headers['cache-control'] ?? '', /public/);
    assert.match(response.body, /<svg/);
    assert.match(response.body, /♥/);
    assert.match(response.body, /aria-label="As de Cœur"/);
  });

  it('sert les jokers, atouts 1..21, cavaliers et l Excuse', async (t) => {
    const app = await createApp();
    t.after(() => app.close());

    const cases: Array<[string, RegExp]> = [
      ['joker-red', /JOKER/],
      ['joker-black', /aria-label="Joker noir"/],
      ['atout-1', /ATOUT/],
      ['atout-21', />21</],
      ['spades-knight', /aria-label="Cavalier de Pique"/],
      ['excuse', /EXCUSE/],
      ['clubs-7', /♣/],
    ];
    for (const [id, expected] of cases) {
      const response = await app.inject({ method: 'GET', url: `/api/card-images/${id}` });
      assert.equal(response.statusCode, 200, `carte ${id}`);
      assert.match(response.headers['content-type'] ?? '', /image\/svg\+xml/);
      assert.match(response.body, expected, `contenu de ${id}`);
    }
  });

  it('retourne 404 pour une carte inconnue', async (t) => {
    const app = await createApp();
    t.after(() => app.close());

    for (const id of ['nope', 'atout-99', 'hearts-foo', 'joker-blue']) {
      const response = await app.inject({ method: 'GET', url: `/api/card-images/${id}` });
      assert.equal(response.statusCode, 404, `carte inconnue ${id}`);
    }
  });

  it("n'injecte aucun HTML/JS via le cardId (échappement XML)", async (t) => {
    const app = await createApp();
    t.after(() => app.close());

    const malicious = encodeURIComponent('\"><img src=x onerror=alert(1)>');
    const response = await app.inject({ method: 'GET', url: `/api/card-images/${malicious}` });

    assert.equal(response.statusCode, 404);
    assert.doesNotMatch(response.body, /<img/);
    assert.doesNotMatch(response.body, /onerror/);
  });
});
