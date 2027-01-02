import { ForumPost } from './campaign';

/**
 * Types partagés de la fonctionnalité « Jeu de cartes » (flag `card-games`).
 * Ce domaine est indépendant des maps tactiques « Cartes » (carte/carte viewer).
 */

export type CardDeckType = '32' | '54' | 'tarot' | 'custom';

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
  handEnabled?: boolean;
  isPrivate?: boolean;
  allowedUserIds?: number[];
  discardEnabled?: boolean;
}

export interface CardGameHand {
  userId: number;
  username: string;
  avatar: string | null;
  isMj: boolean;
  isOwn: boolean;
  /** Main activée pour ce membre (posé par le backend selon les réglages et le rôle).
   *  Une main désactivée ne propose aucune action et n'est pas visible des autres
   *  joueurs, même si sa visibilité publique est activée. */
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
  canAct?: boolean;
  ownHandEnabled: boolean;
}

export interface CardGameView extends CardGameDeckView {
  /** Tous les decks visibles ; absent dans une ancienne vue mono-deck. */
  decks?: CardGameDeckView[];
}

export interface CardGameActionResult {
  game: CardGameView;
  card: CardGameCard | null;
  post: ForumPost | null;
}

/** Corps de la route PUT /api/campaigns/:campaignId/card-game */
export interface CardGameUpdatePayload {
  name?: string;
  deckType: CardDeckType | null;
  customCards?: Array<{ label: string; imageUrl: string }>;
  playersHandEnabled: boolean;
  playersHandPublic: boolean;
  mjHandEnabled: boolean;
  mjHandPublic: boolean;
}

export interface CardGameDeckConfigPayload {
  id?: number;
  name?: string;
  deckType: CardDeckType;
  customCards?: Array<{ label: string; imageUrl: string }>;
  handEnabled: boolean;
  playersHandPublic?: boolean;
  mjHandPublic?: boolean;
  isPrivate?: boolean;
  allowedUserIds?: number[];
  discardEnabled?: boolean;
}

export interface CardGameDecksUpdatePayload {
  decks: CardGameDeckConfigPayload[];
}

export interface CardGameDrawPayload {
  deckId?: number;
  topicId?: number;
}

export interface CardGamePlayPayload {
  deckId?: number;
  cardId?: string;
  targetUserId?: number;
  topicId?: number;
}

export interface CardGameDiscardPayload {
  deckId?: number;
  cardId: string;
  targetUserId?: number;
}
