import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCardGameDecksUpdatePayload,
  getCardGameDecks,
  getDeckTabLabel,
  getNonEmptyHands,
  isDiscardEnabled,
} from './card-game';
import type {
  CardGameHand,
  CardGameSettings,
  CardGameView,
} from '../types/card-game';

const settings: CardGameSettings = {
  playersHandEnabled: true,
  playersHandPublic: false,
  mjHandEnabled: true,
  mjHandPublic: false,
  handEnabled: true,
  isPrivate: false,
  allowedUserIds: [],
  discardEnabled: true,
};

function makeView(overrides: Partial<CardGameView> = {}): CardGameView {
  return {
    id: 1,
    name: 'Réserve test',
    campaignId: 10,
    deckType: '32',
    settings,
    customCards: [],
    deckCount: 32,
    discardCount: 0,
    hands: [],
    recentPlays: [],
    canManage: false,
    ownHandEnabled: true,
    ...overrides,
  };
}

function makeHand(userId: number, cards: CardGameHand['cards']): CardGameHand {
  return {
    userId,
    username: `user${userId}`,
    avatar: null,
    isMj: false,
    isOwn: false,
    handEnabled: true,
    cards,
  };
}

describe('helpers multi-decks', () => {
  it('lit une vue multi-decks et reste compatible avec une ancienne vue singular', () => {
    const legacy = makeView();
    assert.deepEqual(getCardGameDecks(legacy), [legacy]);
    assert.deepEqual(getCardGameDecks(null), []);

    const first = makeView({ id: 1 });
    const second = makeView({ id: 2, deckType: '54' });
    const multi = makeView({ id: 1, decks: [first, second] });
    assert.deepEqual(getCardGameDecks(multi).map((deck) => deck.id), [1, 2]);
  });

  it('active la défausse par défaut mais respecte son désactivation', () => {
    assert.equal(isDiscardEnabled({ ...settings, discardEnabled: undefined }), true);
    assert.equal(isDiscardEnabled({ ...settings, discardEnabled: true }), true);
    assert.equal(isDiscardEnabled({ ...settings, discardEnabled: false }), false);
  });

  it('exclut toutes les mains vides', () => {
    const empty = makeHand(1, []);
    const filled = makeHand(2, [{ id: 'c1', label: 'Carte 1', imageUrl: null }]);
    assert.deepEqual(getNonEmptyHands([empty, filled]), [filled]);
  });

  it('formate les onglets Deck - Nom avec un repli stable basé sur l’identifiant pour les anciens decks', () => {
    assert.equal(getDeckTabLabel(makeView({ id: 41, name: 'Réserve MJ' }), 0), 'Deck - Réserve MJ');
    assert.equal(getDeckTabLabel(makeView({ id: 41, name: '   ' }), 0), 'Deck - Sans nom 41');
    assert.equal(getDeckTabLabel(makeView({ id: 42, name: '' }), 1), 'Deck - Sans nom 42');
  });

  it('construit le payload de plusieurs decks avec ids, ACL et cartes custom nettoyées', () => {
    const payload = buildCardGameDecksUpdatePayload([
      {
        id: 4,
        name: '  Réserve MJ  ',
        deckChoice: 'custom',
        customCards: [
          { label: '  As  ', imageUrl: ' https://example.com/as.png ' },
          { label: '', imageUrl: '' },
        ],
        handEnabled: true,
        playersHandPublic: false,
        mjHandPublic: true,
        isPrivate: true,
        allowedUserIds: [7, 8],
        discardEnabled: false,
      },
      {
        name: 'Réserve joueurs',
        deckChoice: '54',
        customCards: [],
        handEnabled: false,
        playersHandPublic: false,
        mjHandPublic: false,
        isPrivate: false,
        allowedUserIds: [],
        discardEnabled: true,
      },
    ]);

    assert.deepEqual(payload, {
      decks: [
        {
          id: 4,
          name: 'Réserve MJ',
          deckType: 'custom',
          customCards: [{ label: 'As', imageUrl: 'https://example.com/as.png' }],
          handEnabled: true,
          playersHandPublic: false,
          mjHandPublic: true,
          isPrivate: true,
          allowedUserIds: [7, 8],
          discardEnabled: false,
        },
        {
          name: 'Réserve joueurs',
          deckType: '54',
          handEnabled: false,
          playersHandPublic: false,
          mjHandPublic: false,
          isPrivate: false,
          allowedUserIds: [],
          discardEnabled: true,
        },
      ],
    });
  });
});
