import type { ForumPost } from './index.js';

/**
 * Types du domaine « Jeu de cartes » (fonctionnalité expérimentale `card-games`).
 * Ce domaine est indépendant du domaine `carte`/`cartes` qui correspond aux maps tactiques.
 */

export type CardDeckType = '32' | '54' | 'tarot' | 'custom';

/** Rôle persisté d'une main, renseigné au tirage ('mj' ou 'player'). */
export type CardGameHandRole = 'mj' | 'player';

export interface CardGameCard {
  id: string;
  label: string;
  imageUrl: string | null;
}

export interface CardGameSettings {
  playersHandEnabled: boolean;
  playersHandPublic: boolean;
  mjHandEnabled: boolean;
  mjHandPublic: boolean;
  /** Réglage global introduit avec les decks multiples. undefined = ancien mode MJ/joueurs séparé. */
  handEnabled?: boolean;
  /** Un deck privé est invisible et inaccessible hors MJ et joueurs autorisés. */
  isPrivate?: boolean;
  allowedUserIds?: number[];
  /** undefined = true pour les decks persistés avant ce réglage. */
  discardEnabled?: boolean;
}

export interface CardGameHand {
  userId: number;
  username: string;
  avatar: string | null;
  isMj: boolean;
  isOwn: boolean;
  handEnabled: boolean;
  cards: CardGameCard[];
}

export interface CardGamePlay {
  id: number;
  userId: number;
  username: string;
  card: CardGameCard;
  createdAt: string;
  topicId: number | null;
  postId: number | null;
}

export interface CardGameDeckView {
  id: number;
  name: string;
  campaignId: number;
  deckType: CardDeckType;
  settings: CardGameSettings;
  customCards: CardGameCard[];
  deckCount: number;
  discardCount: number;
  hands: CardGameHand[];
  recentPlays: CardGamePlay[];
  canManage: boolean;
  /** Permission de manipulation calculée pour l'appelant. */
  canAct?: boolean;
  ownHandEnabled: boolean;
}

/**
 * Vue additive : les champs racine décrivent le premier deck visible pour
 * préserver les anciens clients ; `decks` contient tous les decks visibles.
 */
export interface CardGameView extends CardGameDeckView {
  decks?: CardGameDeckView[];
}

export interface CardGameActionResult {
  game: CardGameView;
  card: CardGameCard | null;
  post: ForumPost | null;
}

/**
 * Entrée d'historique persistée dans l'état JSON : la carte jouée est
 * attribuée au propriétaire de la main d'où elle provient.
 */
export interface CardGamePlayRecord {
  id: number;
  userId: number;
  username: string;
  cardId: string;
  createdAt: string;
  topicId: number | null;
  postId: number | null;
}

/**
 * État complet du jeu persisté en JSON dans la table `card_game` :
 * définition des cartes, pioche (drawPile[0] = dessus), défausse,
 * mains par utilisateur (clé = userId en chaîne), historique des rôles de
 * chaque main (renseigné au tirage) et historique des cartes jouées.
 *
 * `handRoles` est optionnel : les états JSON hérités d'avant son introduction
 * n'ont pas le champ ; le rôle y est alors inconnu et traité « fail closed ».
 */
export interface CardGameState {
  cards: CardGameCard[];
  drawPile: string[];
  discardPile: string[];
  hands: Record<string, string[]>;
  handRoles?: Record<string, CardGameHandRole>;
  plays: CardGamePlayRecord[];
  nextPlayId: number;
}

/**
 * Enregistrement tel que persisté par le repository (état déjà désérialisé).
 */
export interface CardGameRecord {
  id: number;
  name: string;
  campaignId: number;
  deckType: CardDeckType;
  settings: CardGameSettings;
  state: CardGameState;
  version: number;
}
