import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapCardGameRow } from './card-game.repository.js';
import type { RawCardGameRow } from './card-game.repository.js';

const baseState = {
  cards: [{ id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' }],
  drawPile: ['custom-1'],
  discardPile: [],
  hands: { '7': ['custom-1'] },
  handRoles: { '7': 'player' },
  plays: [
    {
      id: 1,
      userId: 7,
      username: 'bob',
      cardId: 'custom-1',
      createdAt: '2026-01-01T10:00:00.000Z',
      topicId: null,
      postId: null,
    },
  ],
  nextPlayId: 2,
};

function makeRow(overrides: Partial<RawCardGameRow> = {}): RawCardGameRow {
  return {
    id: 4,
    campagne_id: 12,
    deck_type: 'custom',
    name: 'Réserve A',
    players_hand_enabled: 1,
    players_hand_public: 0,
    mj_hand_enabled: 1,
    mj_hand_public: 1,
    state: JSON.stringify(baseState),
    version: 3,
    ...overrides,
  };
}

describe('MysqlCardGameRepository mapping', () => {
  it('mappe les colonnes SQL, convertit les booléens et désérialise l’état JSON', () => {
    const record = mapCardGameRow(makeRow());

    assert.deepEqual(record, {
      id: 4,
      campaignId: 12,
      deckType: 'custom',
      name: 'Réserve A',
      settings: {
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: true,
        mjHandPublic: true,
      },
      state: baseState,
      version: 3,
    });
  });

  it('normalise les identifiants et la version numériques éventuellement en chaîne', () => {
    const row = makeRow({
      id: '4' as unknown as number,
      campagne_id: '12' as unknown as number,
      version: '5' as unknown as number,
      players_hand_enabled: 0,
      mj_hand_public: 0,
    });

    const record = mapCardGameRow(row);

    assert.equal(record.id, 4);
    assert.equal(record.campaignId, 12);
    assert.equal(record.version, 5);
    assert.equal(record.settings.playersHandEnabled, false);
    assert.equal(record.settings.mjHandPublic, false);
  });

  it("hydrate les imageUrl null d'un ancien état standard lors du mapping (sans migration SQL)", () => {
    const row = makeRow({
      deck_type: '32',
      state: JSON.stringify({
        cards: [
          { id: 'hearts-ace', label: 'As de Cœur', imageUrl: null },
          { id: 'spades-7', label: '7 de Pique', imageUrl: null },
          { id: 'hearts-8', label: '8 de Cœur', imageUrl: '/api/card-images/hearts-8' },
        ],
        drawPile: ['hearts-ace', 'spades-7'],
        discardPile: [],
        hands: {},
        handRoles: {},
        plays: [],
        nextPlayId: 1,
      }),
    });

    const record = mapCardGameRow(row);

    assert.equal(record.state.cards[0].imageUrl, '/api/card-images/hearts-ace');
    assert.equal(record.state.cards[1].imageUrl, '/api/card-images/spades-7');
    assert.equal(record.state.cards[2].imageUrl, '/api/card-images/hearts-8', 'déjà hydratée : inchangée');
    assert.deepEqual(record.state.drawPile, ['hearts-ace', 'spades-7'], "reste de l'état préservé");
  });

  it('ne hydrate pas les decks custom lors du mapping (images custom inchangées)', () => {
    const row = makeRow({
      deck_type: 'custom',
      state: JSON.stringify({
        cards: [
          { id: 'custom-1', label: 'Carte A', imageUrl: null },
          { id: 'custom-2', label: 'Carte B', imageUrl: 'https://example.com/b.png' },
        ],
        drawPile: [],
        discardPile: [],
        hands: {},
        handRoles: {},
        plays: [],
        nextPlayId: 1,
      }),
    });

    const record = mapCardGameRow(row);

    assert.equal(record.state.cards[0].imageUrl, null, 'deck custom : aucune hydratation');
    assert.equal(record.state.cards[1].imageUrl, 'https://example.com/b.png');
  });

  it('fournit un nom de repli stable pour les anciens decks sans nom', () => {
    assert.equal(mapCardGameRow(makeRow({ name: '' })).name, 'Sans nom 4');
    assert.equal(mapCardGameRow(makeRow({ name: undefined })).name, 'Sans nom 4');
  });
});
