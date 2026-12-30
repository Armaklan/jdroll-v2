import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCardId,
  cardImageUrl,
  DECK_CARD_IDS,
  hydrateStandardCardImages,
} from './card-catalog.js';
import type { CardGameState } from '../types/card-game.js';

function makeState(cards: Array<{ id: string; label: string; imageUrl: string | null }>): CardGameState {
  return {
    cards,
    drawPile: [],
    discardPile: [],
    hands: {},
    handRoles: {},
    plays: [],
    nextPlayId: 1,
  };
}

describe('cardImageUrl', () => {
  it("construit l'URL locale /api/card-images/<id>", () => {
    assert.equal(cardImageUrl('hearts-ace'), '/api/card-images/hearts-ace');
    assert.equal(cardImageUrl('atout-21'), '/api/card-images/atout-21');
    assert.equal(cardImageUrl('joker-red'), '/api/card-images/joker-red');
    assert.equal(cardImageUrl('excuse'), '/api/card-images/excuse');
  });
});

describe('DECK_CARD_IDS', () => {
  it('définit les ids des decks 32/54/tarot dans leur ordre, tous parsables', () => {
    assert.equal(DECK_CARD_IDS['32'].length, 32);
    assert.equal(DECK_CARD_IDS['54'].length, 54);
    assert.equal(DECK_CARD_IDS['tarot'].length, 78);
    assert.equal(DECK_CARD_IDS['32'][0], 'hearts-7');
    assert.equal(DECK_CARD_IDS['54'][52], 'joker-red');
    assert.equal(DECK_CARD_IDS['54'][53], 'joker-black');
    assert.equal(DECK_CARD_IDS['tarot'][76], 'atout-21');
    assert.equal(DECK_CARD_IDS['tarot'][77], 'excuse');

    for (const id of [...DECK_CARD_IDS['32'], ...DECK_CARD_IDS['54'], ...DECK_CARD_IDS['tarot']]) {
      assert.ok(parseCardId(id), `id standard non parsable : ${id}`);
    }
  });
});

describe('parseCardId', () => {
  it('parse les cartes de enseigne avec libellé, enseignes, symboles et couleurs', () => {
    assert.deepEqual(parseCardId('hearts-ace'), {
      id: 'hearts-ace',
      kind: 'suit',
      label: 'As de Cœur',
      color: '#dc2626',
      suitSymbol: '♥',
      rankShort: 'A',
      atoutNumber: null,
      jokerColor: null,
    });

    const knight = parseCardId('spades-knight');
    assert.equal(knight?.kind, 'suit');
    assert.equal(knight?.label, 'Cavalier de Pique');
    assert.equal(knight?.suitSymbol, '♠');
    assert.equal(knight?.color, '#1e293b', 'pique en noir');
    assert.equal(knight?.rankShort, 'C');

    assert.equal(parseCardId('diamonds-10')?.label, '10 de Carreau');
    assert.equal(parseCardId('diamonds-10')?.suitSymbol, '♦');
    assert.equal(parseCardId('clubs-jack')?.label, 'Valet de Trèfle');
    assert.equal(parseCardId('clubs-jack')?.rankShort, 'V');
    assert.equal(parseCardId('hearts-7')?.rankShort, '7');
    assert.equal(parseCardId('spades-queen')?.rankShort, 'D');
    assert.equal(parseCardId('hearts-king')?.rankShort, 'R');
  });

  it('parse les jokers, les atouts 1..21 et l Excuse', () => {
    const redJoker = parseCardId('joker-red');
    assert.equal(redJoker?.kind, 'joker');
    assert.equal(redJoker?.label, 'Joker rouge');
    assert.equal(redJoker?.jokerColor, 'red');
    assert.equal(redJoker?.color, '#dc2626');

    const blackJoker = parseCardId('joker-black');
    assert.equal(blackJoker?.label, 'Joker noir');
    assert.equal(blackJoker?.jokerColor, 'black');
    assert.equal(blackJoker?.color, '#1e293b');

    const atout1 = parseCardId('atout-1');
    assert.equal(atout1?.kind, 'atout');
    assert.equal(atout1?.label, 'Atout 1');
    assert.equal(atout1?.atoutNumber, 1);

    const atout21 = parseCardId('atout-21');
    assert.equal(atout21?.label, 'Atout 21');
    assert.equal(atout21?.atoutNumber, 21);

    const excuse = parseCardId('excuse');
    assert.equal(excuse?.kind, 'excuse');
    assert.equal(excuse?.label, "L'Excuse");
  });

  it('retourne null pour les ids inconnus ou invalides', () => {
    const invalid = [
      'foo',
      'hearts-foo',
      'foo-ace',
      'atout-0',
      'atout-22',
      'atout-abc',
      'atout-001',
      'joker-blue',
      'joker',
      '',
      'hearts',
      'hearts-ace-extra',
      'Hearts-ace',
      '../../etc/passwd',
      'hearts-ace" onload="alert(1)',
    ];
    for (const id of invalid) {
      assert.equal(parseCardId(id), null, `id devrait être inconnu : ${id}`);
    }
  });
});

describe('hydrateStandardCardImages', () => {
  it('hydrate les imageUrl null des decks standard, sans toucher aux decks custom', () => {
    const standard = hydrateStandardCardImages(
      '32',
      makeState([
        { id: 'hearts-ace', label: 'As de Cœur', imageUrl: null },
        { id: 'spades-7', label: '7 de Pique', imageUrl: '/api/card-images/spades-7' },
      ])
    );
    assert.equal(standard.cards[0].imageUrl, '/api/card-images/hearts-ace');
    assert.equal(standard.cards[1].imageUrl, '/api/card-images/spades-7', 'déjà hydratée : inchangée');

    const custom = hydrateStandardCardImages(
      'custom',
      makeState([
        { id: 'custom-1', label: 'Carte A', imageUrl: null },
        { id: 'custom-2', label: 'Carte B', imageUrl: 'https://example.com/b.png' },
      ])
    );
    assert.equal(custom.cards[0].imageUrl, null, 'deck custom : aucune hydratation');
    assert.equal(custom.cards[1].imageUrl, 'https://example.com/b.png', 'image custom inchangée');
  });

  it("préserve le reste de l'état lors de l'hydratation", () => {
    const state = makeState([{ id: 'hearts-ace', label: 'As de Cœur', imageUrl: null }]);
    state.drawPile = ['hearts-ace'];
    state.hands = { '2': ['hearts-ace'] };
    const hydrated = hydrateStandardCardImages('54', state);
    assert.deepEqual(hydrated.drawPile, ['hearts-ace']);
    assert.deepEqual(hydrated.hands, { '2': ['hearts-ace'] });
    assert.equal(hydrated.cards[0].imageUrl, '/api/card-images/hearts-ace');
  });
});
