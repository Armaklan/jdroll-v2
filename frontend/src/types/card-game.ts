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

export interface CardGameView {
  id: number;
  campaignId: number;
  deckType: CardDeckType;
  settings: CardGameSettings;
  customCards: CardGameCard[];
  deckCount: number;
  discardCount: number;
  hands: CardGameHand[];
  recentPlays: CardGamePlay[];
  canManage: boolean;
  ownHandEnabled: boolean;
}

export interface CardGameActionResult {
  game: CardGameView;
  card: CardGameCard | null;
  post: ForumPost | null;
}

/** Corps de la route PUT /api/campaigns/:campaignId/card-game */
export interface CardGameUpdatePayload {
  deckType: CardDeckType | null;
  customCards?: Array<{ label: string; imageUrl: string }>;
  playersHandEnabled: boolean;
  playersHandPublic: boolean;
  mjHandEnabled: boolean;
  mjHandPublic: boolean;
}

export interface CardGameDrawPayload {
  topicId?: number;
}

export interface CardGamePlayPayload {
  cardId?: string;
  targetUserId?: number;
  topicId?: number;
}

export interface CardGameDiscardPayload {
  cardId: string;
  targetUserId?: number;
}
