import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeck,
  shuffleCardIds,
  createInitialState,
} from './decks.js';
import { ValidationError } from '../../errors/domain.errors.js';
import type { CardGameCard } from '../../types/card-game.js';

describe('buildDeck — deck 32 cartes', () => {
  it('construit 32 cartes : 7 à As dans 4 enseignes, chacune avec une imageUrl locale', () => {
    const deck = buildDeck('32');

    assert.equal(deck.length, 32);
    assert.equal(new Set(deck.map((card) => card.id)).size, 32, 'les identifiants doivent être uniques');
    assert.ok(
      deck.every((card) => card.imageUrl === `/api/card-images/${card.id}`),
      'chaque carte standard a une imageUrl locale /api/card-images/<id>'
    );

    const labels = deck.map((card) => card.label);
    for (const suit of ['Cœur', 'Carreau', 'Trèfle', 'Pique']) {
      for (const rank of ['7', '8', '9', '10', 'Valet', 'Dame', 'Roi', 'As']) {
        assert.ok(labels.includes(`${rank} de ${suit}`), `carte manquante : ${rank} de ${suit}`);
      }
    }
  });

  it('utilise des identifiants stables et explicites', () => {
    const deck = buildDeck('32');
    const byId = new Map(deck.map((card) => [card.id, card]));

    assert.deepEqual(byId.get('hearts-ace'), {
      id: 'hearts-ace',
      label: 'As de Cœur',
      imageUrl: '/api/card-images/hearts-ace',
    });
    assert.deepEqual(byId.get('spades-7'), {
      id: 'spades-7',
      label: '7 de Pique',
      imageUrl: '/api/card-images/spades-7',
    });
    assert.deepEqual(byId.get('diamonds-queen'), {
      id: 'diamonds-queen',
      label: 'Dame de Carreau',
      imageUrl: '/api/card-images/diamonds-queen',
    });
    assert.deepEqual(byId.get('clubs-jack'), {
      id: 'clubs-jack',
      label: 'Valet de Trèfle',
      imageUrl: '/api/card-images/clubs-jack',
    });
  });

  it('assigne à chaque carte standard (32/54/tarot) une imageUrl locale sûre', () => {
    for (const deckType of ['32', '54', 'tarot'] as const) {
      const deck = buildDeck(deckType);
      for (const card of deck) {
        assert.equal(card.imageUrl, `/api/card-images/${card.id}`, `${deckType}:${card.id}`);
        assert.match(card.imageUrl ?? '', /^\/api\/card-images\/[a-z0-9-]+$/);
      }
    }
  });
});

describe('buildDeck — deck 54 cartes', () => {
  it('construit 54 cartes : 52 cartes de enseignes + 2 jokers', () => {
    const deck = buildDeck('54');

    assert.equal(deck.length, 54);
    assert.equal(new Set(deck.map((card) => card.id)).size, 54);

    const labels = deck.map((card) => card.label);
    for (const suit of ['Cœur', 'Carreau', 'Trèfle', 'Pique']) {
      for (const rank of ['As', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valet', 'Dame', 'Roi']) {
        assert.ok(labels.includes(`${rank} de ${suit}`), `carte manquante : ${rank} de ${suit}`);
      }
    }
    assert.ok(labels.includes('Joker rouge'));
    assert.ok(labels.includes('Joker noir'));

    const byId = new Map(deck.map((card) => [card.id, card]));
    assert.deepEqual(byId.get('joker-red'), {
      id: 'joker-red',
      label: 'Joker rouge',
      imageUrl: '/api/card-images/joker-red',
    });
    assert.deepEqual(byId.get('joker-black'), {
      id: 'joker-black',
      label: 'Joker noir',
      imageUrl: '/api/card-images/joker-black',
    });
    assert.equal(byId.get('hearts-2')?.label, '2 de Cœur');
  });
});

describe('buildDeck — deck tarot', () => {
  it('construit 78 cartes : 56 cartes de enseignes avec Cavalier + 21 atouts + Excuse', () => {
    const deck = buildDeck('tarot');

    assert.equal(deck.length, 78);
    assert.equal(new Set(deck.map((card) => card.id)).size, 78);

    const labels = deck.map((card) => card.label);
    for (const suit of ['Cœur', 'Carreau', 'Trèfle', 'Pique']) {
      for (const rank of ['As', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valet', 'Cavalier', 'Dame', 'Roi']) {
        assert.ok(labels.includes(`${rank} de ${suit}`), `carte manquante : ${rank} de ${suit}`);
      }
    }
    for (let i = 1; i <= 21; i++) {
      assert.ok(labels.includes(`Atout ${i}`), `atout manquant : Atout ${i}`);
    }
    assert.ok(labels.includes("L'Excuse"));

    const byId = new Map(deck.map((card) => [card.id, card]));
    assert.equal(byId.get('hearts-knight')?.label, 'Cavalier de Cœur');
    assert.deepEqual(byId.get('atout-1'), { id: 'atout-1', label: 'Atout 1', imageUrl: '/api/card-images/atout-1' });
    assert.equal(byId.get('atout-21')?.label, 'Atout 21');
    assert.deepEqual(byId.get('excuse'), { id: 'excuse', label: "L'Excuse", imageUrl: '/api/card-images/excuse' });
  });
});

describe('buildDeck — deck personnalisé', () => {
  it('construit les cartes fournis avec libellé et image, identifiants custom-N', () => {
    const deck = buildDeck('custom', [
      { label: '  Carte A  ', imageUrl: 'https://example.com/a.png' },
      { label: 'Carte B', imageUrl: 'https://example.com/b.png' },
    ]);

    assert.deepEqual(deck, [
      { id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' },
      { id: 'custom-2', label: 'Carte B', imageUrl: 'https://example.com/b.png' },
    ]);
  });

  it('exige au moins une carte', () => {
    assert.throws(() => buildDeck('custom'), ValidationError);
    assert.throws(() => buildDeck('custom', []), ValidationError);
  });

  it('refuse plus de 200 cartes', () => {
    const cards = Array.from({ length: 201 }, (_, i) => ({ label: `Carte ${i}`, imageUrl: `https://example.com/${i}.png` }));
    assert.throws(() => buildDeck('custom', cards), ValidationError);

    const maxCards = Array.from({ length: 200 }, (_, i) => ({ label: `Carte ${i}`, imageUrl: `https://example.com/${i}.png` }));
    assert.equal(buildDeck('custom', maxCards).length, 200);
  });

  it('exige un libellé et une image non vides pour chaque carte', () => {
    assert.throws(
      () => buildDeck('custom', [{ label: '   ', imageUrl: 'https://example.com/a.png' }]),
      ValidationError
    );
    assert.throws(
      () => buildDeck('custom', [{ label: 'Carte A', imageUrl: '  ' }]),
      ValidationError
    );
  });

  it("n'accepte que des URL HTTP(S) valides ou des chemins /files/ sûrs pour les images", () => {
    assert.throws(
      () => buildDeck('custom', [{ label: 'Carte A', imageUrl: 'x' }]),
      ValidationError
    );
    assert.throws(
      () => buildDeck('custom', [{ label: 'Carte A', imageUrl: 'javascript:alert(1)' }]),
      ValidationError
    );
    assert.throws(
      () => buildDeck('custom', [{ label: 'Carte A', imageUrl: '/files/../secret.png' }]),
      ValidationError
    );
    assert.throws(
      () => buildDeck('custom', [{ label: 'Carte A', imageUrl: 'data:image/png;base64,xxx' }]),
      ValidationError
    );

    const deck = buildDeck('custom', [
      { label: 'Carte A', imageUrl: '/files/uploads/carte-a.png' },
      { label: 'Carte B', imageUrl: 'https://example.com/b.png' },
    ]);
    assert.deepEqual(deck, [
      { id: 'custom-1', label: 'Carte A', imageUrl: '/files/uploads/carte-a.png' },
      { id: 'custom-2', label: 'Carte B', imageUrl: 'https://example.com/b.png' },
    ]);
  });

  it('ignore les cartes personnalisées pour les decks standard', () => {
    const deck = buildDeck('32', [{ label: 'Carte A', imageUrl: 'https://example.com/a.png' }]);
    assert.equal(deck.length, 32);
    assert.ok(deck.every((card) => !card.id.startsWith('custom-')));
  });
});

describe('shuffleCardIds', () => {
  it('retourne une permutation sans muter le tableau source', () => {
    const source = ['a', 'b', 'c', 'd', 'e'];
    const shuffled = shuffleCardIds(source, () => 0.42);

    assert.deepEqual(source, ['a', 'b', 'c', 'd', 'e'], 'le tableau source ne doit pas être muté');
    assert.deepEqual([...shuffled].sort(), ['a', 'b', 'c', 'd', 'e']);
    assert.equal(shuffled.length, source.length);
  });

  it('est déterministe avec un RNG déterministe', () => {
    const source = ['a', 'b', 'c', 'd'];
    // Fisher-Yates descendant avec j = 0 à chaque étape : [a,b,c,d] -> [b,c,d,a]
    assert.deepEqual(shuffleCardIds(source, () => 0), ['b', 'c', 'd', 'a']);
    // Avec un RNG proche de 1, j = i à chaque étape : aucune permutation
    assert.deepEqual(shuffleCardIds(source, () => 0.999999), ['a', 'b', 'c', 'd']);
  });
});

describe('createInitialState', () => {
  const cards: CardGameCard[] = [
    { id: 'c1', label: 'Carte 1', imageUrl: null },
    { id: 'c2', label: 'Carte 2', imageUrl: null },
    { id: 'c3', label: 'Carte 3', imageUrl: null },
  ];

  it('initialise la pioche mélangée, la défausse, les mains et l\'historique vides', () => {
    const state = createInitialState(cards, () => 0.999999);

    assert.deepEqual(state.cards, cards);
    assert.deepEqual(state.drawPile, ['c1', 'c2', 'c3']);
    assert.deepEqual(state.discardPile, []);
    assert.deepEqual(state.hands, {});
    assert.deepEqual(state.handRoles, {}, 'aucun role de main au demarrage');
    assert.deepEqual(state.plays, []);
    assert.equal(state.nextPlayId, 1);
  });

  it('mélange la pioche avec le RNG fourni', () => {
    const state = createInitialState(cards, () => 0);
    assert.deepEqual([...state.drawPile].sort(), ['c1', 'c2', 'c3']);
    assert.notDeepEqual(state.drawPile, ['c1', 'c2', 'c3']);
  });
});
