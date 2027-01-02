import {
  ICardGameRepository,
  cardGameRepository,
} from '../repositories/card-game.repository.js';
import { ICampaignRepository, campaignRepository } from '../repositories/campaign.repository.js';
import { IUserRepository, userRepository } from '../repositories/user.repository.js';
import {
  CampaignPermissionService,
  campaignPermissionService,
} from '../services/campaign-permission.service.js';
import {
  CampaignNotFoundError,
  ForbiddenError,
} from '../errors/domain.errors.js';
import {
  canAccessCardGameDeck,
  getPersistedHandRole,
  isHandEnabledFor,
  normalizeCardGameSettings,
} from '../usecases/card-game/card-game-context.js';
import type {
  CardGameCard,
  CardGameDeckView,
  CardGameHand,
  CardGamePlay,
  CardGameRecord,
  CardGameView,
} from '../types/card-game.js';

const RECENT_PLAYS_LIMIT = 20;
const ADMIN_PROFIL = 2;

interface ViewerContext {
  userId: number;
  isMj: boolean;
  isParticipant: boolean;
}

/**
 * Lectures du Jeu de cartes. Chaque deck est filtré indépendamment : un deck
 * privé ne fuite ni compteurs, ni cartes custom, ni mains, ni historique. Les
 * mains vides ne sont jamais exposées. Les champs racine restent ceux du
 * premier deck visible pour compatibilité avec l'ancien contrat mono-deck.
 */
export class CardGameQueries {
  constructor(
    private readonly cardGameRepo: ICardGameRepository = cardGameRepository,
    private readonly campaignRepo: ICampaignRepository = campaignRepository,
    private readonly userRepo: IUserRepository = userRepository,
    private readonly permissionService: CampaignPermissionService = campaignPermissionService
  ) {}

  async getCardGameView(
    campaignId: number,
    userId: number,
    userProfil: number
  ): Promise<CardGameView | null> {
    const campaign = await this.campaignRepo.findById(campaignId);
    if (!campaign) {
      throw new CampaignNotFoundError(`La campagne avec l'identifiant ${campaignId} n'existe pas`);
    }

    const isMj = await this.permissionService.hasMjRights(campaignId, campaign.mjId, userId);
    const isParticipant = isMj
      ? true
      : await this.campaignRepo.isUserCampaignParticipant(campaignId, userId);
    const isAdmin = userProfil === ADMIN_PROFIL;

    if (!isMj && !isParticipant && !isAdmin) {
      throw new ForbiddenError('Vous n\'êtes pas membre de cette campagne');
    }

    const records = await this.cardGameRepo.findAllByCampaignId(campaignId);
    if (records.length === 0) {
      return null;
    }

    const viewer: ViewerContext = { userId, isMj, isParticipant };
    const visibleRecords = records.filter((record) =>
      // Le profil administrateur ne contourne jamais l'ACL d'un deck privé.
      canAccessCardGameDeck(record.settings, userId, isMj)
    );
    if (visibleRecords.length === 0) {
      return null;
    }

    const decks: CardGameDeckView[] = [];
    for (const record of visibleRecords) {
      decks.push(await this.buildDeckView(record, viewer));
    }

    return { ...decks[0], decks };
  }

  private async buildDeckView(
    record: CardGameRecord,
    viewer: ViewerContext
  ): Promise<CardGameDeckView> {
    const { userId, isMj, isParticipant } = viewer;
    const { state } = record;
    const settings = normalizeCardGameSettings(record.settings);
    const cardsById = new Map<string, CardGameCard>(state.cards.map((card) => [card.id, card]));
    const canAct =
      (isMj || isParticipant) && canAccessCardGameDeck(record.settings, userId, isMj);

    const hands: CardGameHand[] = [];
    for (const [userIdKey, cardIds] of Object.entries(state.hands)) {
      // Une entrée vide est un artefact de persistance : elle ne doit jamais
      // produire un panneau « main vide » chez le propriétaire, le MJ ou autrui.
      if (!Array.isArray(cardIds) || cardIds.length === 0) {
        continue;
      }

      const handUserId = Number(userIdKey);
      const isOwn = handUserId === userId;
      const role = getPersistedHandRole(state, handUserId);
      const handIsMj = role === 'mj';
      const handEnabled = role === null ? false : isHandEnabledFor(record.settings, handIsMj);
      const isPublic =
        role === null ? false : handIsMj
          ? record.settings.mjHandPublic
          : record.settings.playersHandPublic;

      if (!handEnabled || (!isMj && !isParticipant)) {
        continue;
      }
      if (!isMj && !isOwn && !isPublic) {
        continue;
      }

      const user = await this.userRepo.findById(handUserId);
      hands.push({
        userId: handUserId,
        username: user?.username ?? 'Inconnu',
        avatar: user?.avatar || null,
        isMj: handIsMj,
        isOwn,
        handEnabled,
        cards: cardIds
          .map((cardId) => cardsById.get(cardId))
          .filter((card): card is CardGameCard => Boolean(card)),
      });
    }

    const sortedPlays = [...state.plays].sort((a, b) => b.id - a.id);
    const visiblePlays = isMj
      ? sortedPlays
      : isParticipant
        ? sortedPlays.filter((play) => play.userId === userId)
        : [];
    const recentPlays: CardGamePlay[] = visiblePlays
      .slice(0, RECENT_PLAYS_LIMIT)
      .map((play) => {
        const card = cardsById.get(play.cardId);
        if (!card) {
          return null;
        }
        return {
          id: play.id,
          userId: play.userId,
          username: play.username,
          card,
          createdAt: play.createdAt,
          topicId: play.topicId,
          postId: play.postId,
        };
      })
      .filter((play): play is CardGamePlay => play !== null);

    return {
      id: record.id,
      name: record.name,
      campaignId: record.campaignId,
      deckType: record.deckType,
      settings,
      customCards: record.deckType === 'custom' ? state.cards : [],
      deckCount: state.drawPile.length,
      discardCount: state.discardPile.length,
      hands,
      recentPlays,
      canManage: isMj,
      canAct,
      ownHandEnabled: isHandEnabledFor(record.settings, isMj),
    };
  }
}

export const cardGameQueries = new CardGameQueries();
