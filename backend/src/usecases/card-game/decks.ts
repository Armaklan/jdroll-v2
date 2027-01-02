import { ValidationError } from '../../errors/domain.errors.js';
import { isValidCardImageUrl } from '../../utils/card-game-image.js';
import {
  DECK_CARD_IDS,
  parseCardId,
  cardImageUrl,
  type StandardDeckType,
} from '../../utils/card-catalog.js';
import type { CardDeckType, CardGameCard, CardGameSettings, CardGameState } from '../../types/card-game.js';

/**
 * Construction des decks du Jeu de cartes et mélange déterministe (RNG injecté).
 * Les decks standard s'appuient sur le catalogue canonique (utils/card-catalog)
 * : identifiants, libellés et imageUrl locale `/api/card-images/<id>`.
 */

export const MAX_CUSTOM_CARDS = 200;

export interface CustomCardInput {
  label: string;
  imageUrl: string;
}

function buildStandardDeck(deckType: StandardDeckType): CardGameCard[] {
  return DECK_CARD_IDS[deckType].map((id) => {
    const descriptor = parseCardId(id);
    if (!descriptor) {
      throw new Error(`Carte standard absente du catalogue : ${id}`);
    }
    return { id, label: descriptor.label, imageUrl: cardImageUrl(id) };
  });
}

/**
 * Construit la définition complète des cartes d'un deck.
 * Les decks standard reçoivent une imageUrl locale `/api/card-images/<id>` et
 * ignorent `customCards`. Pour un deck `custom`, au moins 1 carte et au maximum
 * 200, chacune avec libellé et image requis (URL HTTP(S) ou chemin local sûr).
 */
export function buildDeck(deckType: CardDeckType, customCards?: CustomCardInput[]): CardGameCard[] {
  if (deckType !== 'custom') {
    return buildStandardDeck(deckType);
  }

  if (!customCards || customCards.length === 0) {
    throw new ValidationError('Un deck personnalisé doit contenir au moins une carte');
  }
  if (customCards.length > MAX_CUSTOM_CARDS) {
    throw new ValidationError(`Un deck personnalisé ne peut pas contenir plus de ${MAX_CUSTOM_CARDS} cartes`);
  }
  return customCards.map((card, index) => {
    const label = (card.label ?? '').trim();
    const imageUrl = (card.imageUrl ?? '').trim();
    if (!label) {
      throw new ValidationError(`La carte ${index + 1} du deck personnalisé doit avoir un libellé`);
    }
    if (!imageUrl) {
      throw new ValidationError(`La carte ${index + 1} du deck personnalisé doit avoir une image`);
    }
    if (!isValidCardImageUrl(imageUrl)) {
      throw new ValidationError(
        `L'image de la carte ${index + 1} du deck personnalisé doit être une URL HTTP(S) valide ou un chemin local sûr (/files/..., /api/card-images/...)`
      );
    }
    return { id: `custom-${index + 1}`, label, imageUrl };
  });
}

/**
 * Mélange de Fisher-Yates avec RNG injecté (déterministe dans les tests).
 * Retourne un nouveau tableau sans muter la source.
 */
export function shuffleCardIds(ids: string[], rng: () => number): string[] {
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Place une carte jouée/défaussée. Sans défausse, elle retourne immédiatement
 * dans la pioche et toute la pioche est mélangée avec le RNG injecté.
 */
export function discardOrRecycleCard(
  state: CardGameState,
  settings: CardGameSettings,
  cardId: string,
  rng: () => number
): void {
  if (settings.discardEnabled !== false) {
    state.discardPile = [...state.discardPile, cardId];
    return;
  }
  state.drawPile = shuffleCardIds([...state.drawPile, cardId], rng);
}

/**
 * État initial d'un jeu : pioche mélangée contenant toutes les cartes,
 * défausse, mains et historique vides.
 */
export function createInitialState(cards: CardGameCard[], rng: () => number): CardGameState {
  return {
    cards,
    drawPile: shuffleCardIds(cards.map((card) => card.id), rng),
    discardPile: [],
    hands: {},
    handRoles: {},
    plays: [],
    nextPlayId: 1,
  };
}
