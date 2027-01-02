import {
  CardGameActionResult,
  CardGameDiscardPayload,
  CardGameDrawPayload,
  CardGameDecksUpdatePayload,
  CardGamePlayPayload,
  CardGameUpdatePayload,
  CardGameView,
} from '../types/card-game';
import { getToken } from './auth';

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(endpoint, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || `Erreur requête (${response.status})`);
  }

  return data as T;
}

/**
 * Client API de la fonctionnalité « Jeu de cartes » (flag `card-games`).
 */
export const cardGamesApi = {
  async getCardGame(campaignId: number): Promise<{ game: CardGameView | null }> {
    return request<{ game: CardGameView | null }>(`/api/campaigns/${campaignId}/card-game`);
  },

  async updateCardGame(
    campaignId: number,
    payload: CardGameUpdatePayload | CardGameDecksUpdatePayload
  ): Promise<{ game: CardGameView | null }> {
    return request<{ game: CardGameView | null }>(`/api/campaigns/${campaignId}/card-game`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async draw(campaignId: number, payload: CardGameDrawPayload = {}): Promise<CardGameActionResult> {
    return request<CardGameActionResult>(`/api/campaigns/${campaignId}/card-game/draw`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async play(campaignId: number, payload: CardGamePlayPayload = {}): Promise<CardGameActionResult> {
    return request<CardGameActionResult>(`/api/campaigns/${campaignId}/card-game/play`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async discard(
    campaignId: number,
    payload: CardGameDiscardPayload
  ): Promise<CardGameActionResult> {
    return request<CardGameActionResult>(`/api/campaigns/${campaignId}/card-game/discard`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async shuffleDiscard(campaignId: number, deckId?: number): Promise<CardGameActionResult> {
    return request<CardGameActionResult>(`/api/campaigns/${campaignId}/card-game/shuffle-discard`, {
      method: 'POST',
      body: JSON.stringify(deckId === undefined ? {} : { deckId }),
    });
  },
};
