/**
 * « Request gate » anti-réponses obsolètes.
 *
 * Chaque requête asynchrone (chargement, sauvegarde) enregistre un couple
 * (campaignId, requestId). Une réponse, une erreur ou un finally ne doit être
 * appliqué que si ce couple est toujours courant : cela ignore les réponses
 * d'une requête précédente (request id plus ancien) ou d'une autre campagne
 * (changement de campagne → reset du gate, requêtes en vol invalidées).
 *
 * Logique pure, testée unitairement ; utilisée par `useCardGame` et
 * `CampaignCardGameConfig`.
 */

export interface RequestGateState {
  campaignId: number;
  requestId: number;
}

export function createRequestGate(campaignId: number): RequestGateState {
  return { campaignId, requestId: 0 };
}

export interface BeginRequestResult {
  /** Nouvel état du gate (à stocker dans la ref). */
  state: RequestGateState;
  /** Identifiant de la requête qui démarre. */
  requestId: number;
  /** True si la campagne a changé : l'état applicatif doit être réinitialisé
   *  et toutes les requêtes en vol sont invalidées. */
  campaignChanged: boolean;
}

export function beginRequest(
  state: RequestGateState,
  campaignId: number
): BeginRequestResult {
  const campaignChanged = state.campaignId !== campaignId;
  const requestId = state.requestId + 1;
  return {
    state: { campaignId, requestId },
    requestId,
    campaignChanged,
  };
}

/** True si la requête (campaignId, requestId) est encore la plus récente
 *  pour la campagne courante. */
export function isCurrentRequest(
  state: RequestGateState,
  campaignId: number,
  requestId: number
): boolean {
  return state.campaignId === campaignId && state.requestId === requestId;
}
