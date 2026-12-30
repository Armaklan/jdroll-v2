import { useCallback, useEffect, useRef, useState } from 'react';
import { cardGamesApi } from '../api/card-games';
import { CardGameView } from '../types/card-game';
import {
  beginRequest,
  createRequestGate,
  isCurrentRequest,
} from '../utils/request-gate';

/**
 * Charge la vue « Jeu de cartes » d'une campagne (GET /api/campaigns/:id/card-game).
 *
 * @param campaignId identifiant de la campagne (0 = inactif)
 * @param enabled    ne déclenche la requête que si true (flag actif + membre).
 *                   Sinon, aucune requête n'est émise et le jeu reste null.
 *
 * Anti-réponses obsolètes : chaque requête est protégée par un « request gate »
 * (campaignId + request id). Les réponses, erreurs et finally d'une requête
 * précédente ou d'une autre campagne sont ignorés ; l'état est réinitialisé
 * au changement de campagne.
 */
export function useCardGame(campaignId: number, enabled: boolean) {
  const [game, setGame] = useState<CardGameView | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const gateRef = useRef(createRequestGate(campaignId));

  const refresh = useCallback(async () => {
    const { state, requestId, campaignChanged } = beginRequest(gateRef.current, campaignId);
    gateRef.current = state;
    const isCurrent = () => isCurrentRequest(gateRef.current, campaignId, requestId);

    // Changement de campagne : réinitialise l'état et invalide les requêtes en vol
    if (campaignChanged) {
      setGame(null);
      setError(null);
      setIsLoading(false);
    }

    if (!enabled || !campaignId) {
      setGame(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const res = await cardGamesApi.getCardGame(campaignId);
      if (!isCurrent()) return; // réponse obsolète (requête précédente ou autre campagne)
      setGame(res.game);
    } catch (err: any) {
      if (!isCurrent()) return;
      setGame(null);
      setError(err?.message || 'Erreur lors du chargement du jeu de cartes');
    } finally {
      if (!isCurrent()) return;
      setIsLoading(false);
    }
  }, [campaignId, enabled]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { game, setGame, isLoading, error, refresh };
}
