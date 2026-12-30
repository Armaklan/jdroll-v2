import type { CardDeckType, CardGameState } from '../types/card-game.js';

/**
 * Catalogue canonique des cartes standard du Jeu de cartes : enseignes,
 * rangs, identifiants, libellés et URLs d'images locales. Source unique de
 * vérité partagée par la construction des decks (decks.ts), le rendu SVG
 * (card-image-svg.ts) et l'hydratation des états persistés.
 */

export const CARD_IMAGE_BASE_URL = '/api/card-images';

export const INK_RED = '#dc2626';
export const INK_BLACK = '#1e293b';
export const ATOUT_COLOR = '#b45309';
export const EXCUSE_COLOR = '#7c3aed';

export type CardKind = 'suit' | 'joker' | 'atout' | 'excuse';

export interface CardDescriptor {
  id: string;
  kind: CardKind;
  label: string;
  /** Couleur d'encre principale du rendu SVG. */
  color: string;
  suitSymbol: string | null;
  rankShort: string | null;
  atoutNumber: number | null;
  jokerColor: 'red' | 'black' | null;
}

export interface SuitDefinition {
  key: string;
  label: string;
  symbol: string;
  color: string;
}

export const SUITS: SuitDefinition[] = [
  { key: 'hearts', label: 'Cœur', symbol: '♥', color: INK_RED },
  { key: 'diamonds', label: 'Carreau', symbol: '♦', color: INK_RED },
  { key: 'clubs', label: 'Trèfle', symbol: '♣', color: INK_BLACK },
  { key: 'spades', label: 'Pique', symbol: '♠', color: INK_BLACK },
];

export interface RankDefinition {
  key: string;
  label: string;
  short: string;
}

export const RANKS: RankDefinition[] = [
  { key: 'ace', label: 'As', short: 'A' },
  { key: '2', label: '2', short: '2' },
  { key: '3', label: '3', short: '3' },
  { key: '4', label: '4', short: '4' },
  { key: '5', label: '5', short: '5' },
  { key: '6', label: '6', short: '6' },
  { key: '7', label: '7', short: '7' },
  { key: '8', label: '8', short: '8' },
  { key: '9', label: '9', short: '9' },
  { key: '10', label: '10', short: '10' },
  { key: 'jack', label: 'Valet', short: 'V' },
  { key: 'knight', label: 'Cavalier', short: 'C' },
  { key: 'queen', label: 'Dame', short: 'D' },
  { key: 'king', label: 'Roi', short: 'R' },
];

const SUIT_BY_KEY = new Map(SUITS.map((suit) => [suit.key, suit]));
const RANK_BY_KEY = new Map(RANKS.map((rank) => [rank.key, rank]));

const RANKS_32_KEYS = ['7', '8', '9', '10', 'jack', 'queen', 'king', 'ace'];
const RANKS_54_KEYS = ['ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king'];
const RANKS_TAROT_KEYS = ['ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'knight', 'queen', 'king'];

function suitCardIds(rankKeys: string[]): string[] {
  const ids: string[] = [];
  for (const suit of SUITS) {
    for (const rankKey of rankKeys) {
      ids.push(`${suit.key}-${rankKey}`);
    }
  }
  return ids;
}

export type StandardDeckType = '32' | '54' | 'tarot';

/** Identifiants des cartes standard, dans l'ordre de construction des decks. */
export const DECK_CARD_IDS: Record<StandardDeckType, string[]> = {
  '32': suitCardIds(RANKS_32_KEYS),
  '54': [...suitCardIds(RANKS_54_KEYS), 'joker-red', 'joker-black'],
  tarot: [
    ...suitCardIds(RANKS_TAROT_KEYS),
    ...Array.from({ length: 21 }, (_, index) => `atout-${index + 1}`),
    'excuse',
  ],
};

/** URL locale de l'image SVG d'une carte. */
export function cardImageUrl(cardId: string): string {
  return `${CARD_IMAGE_BASE_URL}/${cardId}`;
}

/**
 * Parse un identifiant de carte standard en descripteur complet.
 * Retourne null pour tout id inconnu ou invalide (jamais d'exception).
 */
export function parseCardId(cardId: string): CardDescriptor | null {
  if (typeof cardId !== 'string' || cardId.length === 0 || cardId.length > 100) {
    return null;
  }

  if (cardId === 'excuse') {
    return {
      id: cardId,
      kind: 'excuse',
      label: "L'Excuse",
      color: EXCUSE_COLOR,
      suitSymbol: null,
      rankShort: null,
      atoutNumber: null,
      jokerColor: null,
    };
  }

  if (cardId === 'joker-red' || cardId === 'joker-black') {
    const jokerColor = cardId === 'joker-red' ? 'red' : 'black';
    return {
      id: cardId,
      kind: 'joker',
      label: jokerColor === 'red' ? 'Joker rouge' : 'Joker noir',
      color: jokerColor === 'red' ? INK_RED : INK_BLACK,
      suitSymbol: null,
      rankShort: null,
      atoutNumber: null,
      jokerColor,
    };
  }

  const atoutMatch = /^atout-(\d{1,2})$/.exec(cardId);
  if (atoutMatch) {
    const atoutNumber = Number(atoutMatch[1]);
    if (atoutNumber < 1 || atoutNumber > 21) {
      return null;
    }
    return {
      id: cardId,
      kind: 'atout',
      label: `Atout ${atoutNumber}`,
      color: ATOUT_COLOR,
      suitSymbol: null,
      rankShort: null,
      atoutNumber,
      jokerColor: null,
    };
  }

  const suitMatch = /^([a-z]+)-([a-z0-9]+)$/.exec(cardId);
  if (suitMatch) {
    const suit = SUIT_BY_KEY.get(suitMatch[1]);
    const rank = RANK_BY_KEY.get(suitMatch[2]);
    if (suit && rank) {
      return {
        id: cardId,
        kind: 'suit',
        label: `${rank.label} de ${suit.label}`,
        color: suit.color,
        suitSymbol: suit.symbol,
        rankShort: rank.short,
        atoutNumber: null,
        jokerColor: null,
      };
    }
  }

  return null;
}

/**
 * Hydrate les `imageUrl` null d'un état persisté ancien avec l'URL locale
 * `/api/card-images/<id>`. Les decks custom ne sont jamais modifiés et les
 * images déjà renseignées sont conservées. Sans migration SQL.
 */
export function hydrateStandardCardImages(deckType: CardDeckType, state: CardGameState): CardGameState {
  if (deckType === 'custom') {
    return state;
  }
  let changed = false;
  const cards = state.cards.map((card) => {
    if (card.imageUrl === null || card.imageUrl === undefined) {
      changed = true;
      return { ...card, imageUrl: cardImageUrl(card.id) };
    }
    return card;
  });
  return changed ? { ...state, cards } : state;
}
