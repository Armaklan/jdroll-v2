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
import { getPersistedHandRole } from '../usecases/card-game/card-game-context.js';
import type {
  CardGameCard,
  CardGameHand,
  CardGamePlay,
  CardGameView,
} from '../types/card-game.js';

const RECENT_PLAYS_LIMIT = 20;
const ADMIN_PROFIL = 2;

/**
 * Lectures du Jeu de cartes : construction de la vue filtrée selon le rôle
 * de l'appelant. Ne jamais fuiter les cartes d'une main privée.
 *
 * Visibilité des mains : une main n'est exposée que si elle est ACTIVE,
 * pour tout le monde (propriétaire, autres membres, vue MJ) ; les mains
 * désactivées et les rôles inconnus (fail closed) sont ignorés. Ensuite, un
 * non-MJ ne voit que sa propre main et les mains d'autrui publiques. Le rôle
 * persisté (handRoles, renseigné au tirage) gouverne visibilité, isMj et
 * handEnabled — jamais les droits actuels recalculés. `canManage` reflète
 * uniquement les vrais droits MJ (isMj).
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

    const record = await this.cardGameRepo.findByCampaignId(campaignId);
    if (!record) {
      return null;
    }

    const { settings, state } = record;
    const cardsById = new Map<string, CardGameCard>(state.cards.map((card) => [card.id, card]));

    const hands: CardGameHand[] = [];
    for (const [userIdKey, cardIds] of Object.entries(state.hands)) {
      const handUserId = Number(userIdKey);
      const isOwn = handUserId === userId;

      // La visibilité et l'état activé d'une main suivent son rôle PERSISTÉ
      // (renseigné au tirage), jamais les droits actuels recalculés : une
      // ancienne main MJ privée ne devient jamais publique après rétrogradation.
      // Rôle inconnu (état hérité) : fail closed envers les autres joueurs.
      const role = getPersistedHandRole(state, handUserId);
      const handIsMj = role === 'mj';
      const handEnabled =
        role === null ? false : role === 'mj' ? settings.mjHandEnabled : settings.playersHandEnabled;
      const isPublic =
        role === null ? false : role === 'mj' ? settings.mjHandPublic : settings.playersHandPublic;

      // Règle explicite : une main n'est visible que si elle est ACTIVE, pour
      // TOUT le monde (propriétaire, autres membres, vue MJ). Rôle inconnu →
      // handEnabled=false → fail closed, donc invisible partout.
      if (!handEnabled) {
        continue;
      }
      if (!isMj && !isOwn && !isPublic) {
        // Un non-MJ ne reçoit que sa propre main et les mains d'autrui publiques.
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
    const visiblePlays = isMj ? sortedPlays : sortedPlays.filter((play) => play.userId === userId);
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
      campaignId: record.campaignId,
      deckType: record.deckType,
      settings,
      customCards: record.deckType === 'custom' ? state.cards : [],
      deckCount: state.drawPile.length,
      discardCount: state.discardPile.length,
      hands,
      recentPlays,
      canManage: isMj,
      ownHandEnabled: isMj ? settings.mjHandEnabled : settings.playersHandEnabled,
    };
  }
}

export const cardGameQueries = new CardGameQueries();
