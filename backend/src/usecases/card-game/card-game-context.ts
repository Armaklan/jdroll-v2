import type { ICardGameRepository } from '../../repositories/card-game.repository.js';
import type { ICampaignRepository } from '../../repositories/campaign.repository.js';
import type { CampaignPermissionService } from '../../services/campaign-permission.service.js';
import {
  CampaignNotFoundError,
  CardGameNotFoundError,
  CardNotInHandError,
  EmptyDeckError,
  ForbiddenError,
  ValidationError,
} from '../../errors/domain.errors.js';
import type { CampaignSummary } from '../../types/index.js';
import type {
  CardGameCard,
  CardGameHandRole,
  CardGameRecord,
  CardGameSettings,
  CardGameState,
} from '../../types/card-game.js';

/**
 * Helpers partagés par les use cases d'action du Jeu de cartes.
 */

export interface CardGameActionContext {
  campaign: CampaignSummary;
  record: CardGameRecord;
  isMj: boolean;
}

export interface CardGameContextDeps {
  campaignRepo: ICampaignRepository;
  cardGameRepo: ICardGameRepository;
  permissionService: CampaignPermissionService;
}

export function isDiscardEnabled(settings: CardGameSettings): boolean {
  return settings.discardEnabled !== false;
}

export function canAccessCardGameDeck(
  settings: CardGameSettings,
  userId: number,
  isMj: boolean
): boolean {
  if (settings.isPrivate !== true) return true;
  return isMj || (settings.allowedUserIds ?? []).includes(userId);
}

/** Normalise les nouveaux réglages pour les anciens decks persistés. */
export function normalizeCardGameSettings(settings: CardGameSettings): CardGameSettings {
  return {
    ...settings,
    handEnabled: settings.handEnabled ?? (settings.playersHandEnabled || settings.mjHandEnabled),
    isPrivate: settings.isPrivate === true,
    allowedUserIds: [...(settings.allowedUserIds ?? [])],
    discardEnabled: isDiscardEnabled(settings),
  };
}

/**
 * Charge le contexte d'une action : campagne, membre et deck demandé. Sans
 * deckId, un seul deck accessible peut être implicite ; plusieurs decks
 * accessibles rendent le deckId obligatoire.
 */
export async function loadCardGameContext(
  deps: CardGameContextDeps,
  campaignId: number,
  userId: number,
  deckId?: number
): Promise<CardGameActionContext> {
  const campaign = await deps.campaignRepo.findById(campaignId);
  if (!campaign) {
    throw new CampaignNotFoundError(`La campagne avec l'identifiant ${campaignId} n'existe pas`);
  }

  const isMj = await deps.permissionService.hasMjRights(campaignId, campaign.mjId, userId);
  const isParticipant = isMj
    ? true
    : await deps.campaignRepo.isUserCampaignParticipant(campaignId, userId);
  if (!isMj && !isParticipant) {
    throw new ForbiddenError('Vous n\'êtes pas membre de cette campagne');
  }

  const records = await deps.cardGameRepo.findAllByCampaignId(campaignId);
  if (records.length === 0) {
    throw new CardGameNotFoundError();
  }

  let record: CardGameRecord | undefined;
  if (deckId !== undefined) {
    record = records.find((item) => item.id === deckId);
    if (!record) {
      throw new CardGameNotFoundError();
    }
    if (!canAccessCardGameDeck(record.settings, userId, isMj)) {
      throw new ForbiddenError('Vous n\'avez pas accès à ce deck privé');
    }
  } else {
    const accessibleRecords = records.filter((item) =>
      canAccessCardGameDeck(item.settings, userId, isMj)
    );
    if (accessibleRecords.length === 0) {
      throw new ForbiddenError('Vous n\'avez accès à aucun deck de cette campagne');
    }
    if (accessibleRecords.length > 1) {
      throw new ValidationError('Le deckId est requis lorsque plusieurs decks sont accessibles');
    }
    record = accessibleRecords[0];
  }

  return { campaign, record, isMj };
}

/** La main est-elle activée pour ce rôle (MJ ou joueur) ? */
export function isHandEnabledFor(settings: CardGameSettings, isMj: boolean): boolean {
  return settings.handEnabled ?? (isMj ? settings.mjHandEnabled : settings.playersHandEnabled);
}

export function findCardById(state: CardGameState, cardId: string): CardGameCard | null {
  return state.cards.find((card) => card.id === cardId) ?? null;
}

/** Copie profonde de l'état pour travailler hors de l'enregistrement persisté. */
export function copyCardGameState(state: CardGameState): CardGameState {
  return JSON.parse(JSON.stringify(state)) as CardGameState;
}

/**
 * Retire la carte du dessus de la pioche (drawPile[0]).
 * Lève EmptyDeckError si la pioche est vide : on ne recycle jamais silencieusement.
 */
export function drawTopCard(state: CardGameState): CardGameCard {
  const cardId = state.drawPile[0];
  const card = cardId ? findCardById(state, cardId) : null;
  if (!card) {
    throw new EmptyDeckError();
  }
  state.drawPile = state.drawPile.slice(1);
  return card;
}

/**
 * Retire une carte de la main d'un utilisateur et la retourne.
 * Lève CardNotInHandError si la carte n'y est pas. Supprime l'entrée de main
 * lorsqu'elle devient vide (l'historique handRoles est conservé).
 */
export function takeCardFromHand(state: CardGameState, userId: number, cardId: string): CardGameCard {
  const key = String(userId);
  const hand = state.hands[key];
  const card = hand && hand.includes(cardId) ? findCardById(state, cardId) : null;
  if (!hand || !card) {
    throw new CardNotInHandError();
  }
  const remaining = hand.filter((id) => id !== cardId);
  if (remaining.length === 0) {
    delete state.hands[key];
  } else {
    state.hands[key] = remaining;
  }
  return card;
}

/**
 * Rôle persisté d'une main (renseigné au tirage), ou null si inconnu
 * (état JSON hérité d'avant l'introduction de handRoles).
 */
export function getPersistedHandRole(state: CardGameState, userId: number): CardGameHandRole | null {
  return state.handRoles?.[String(userId)] ?? null;
}

/**
 * Valide qu'une action portant un cardId (jouer/défausser) peut être effectuée
 * sur la main de `userId`, puis retire et retourne la carte.
 *
 * La main source est validée avec son **rôle persisté** (et non les droits
 * actuels recalculés) et le réglage activé correspondant :
 * - pas de main : CardNotInHandError ;
 * - rôle inconnu (main héritée) : fail closed, ValidationError ;
 * - main désactivée pour son rôle persisté : ValidationError ;
 * - carte absente de la main : CardNotInHandError.
 */
export function assertCardActionOnHand(
  state: CardGameState,
  settings: CardGameSettings,
  userId: number,
  cardId: string
): CardGameCard {
  const hand = state.hands[String(userId)];
  if (!hand || hand.length === 0) {
    throw new CardNotInHandError();
  }
  const role = getPersistedHandRole(state, userId);
  if (role === null) {
    throw new ValidationError('Le rôle de cette main est inconnu : aucune action ne peut y être effectuée');
  }
  const enabled = role === 'mj' ? settings.mjHandEnabled : settings.playersHandEnabled;
  if (!enabled) {
    throw new ValidationError("Cette main n'est pas activée");
  }
  return takeCardFromHand(state, userId, cardId);
}
