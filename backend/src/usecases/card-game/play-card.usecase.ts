import {
  ICardGameRepository,
  cardGameRepository,
} from '../../repositories/card-game.repository.js';
import { ICampaignRepository, campaignRepository } from '../../repositories/campaign.repository.js';
import { IForumRepository, forumRepository } from '../../repositories/forum.repository.js';
import { IUserRepository, userRepository } from '../../repositories/user.repository.js';
import {
  CampaignPermissionService,
  campaignPermissionService,
} from '../../services/campaign-permission.service.js';
import { IEventBus, domainEventBus } from '../../events/event-bus.js';
import { CardGameConflictError, ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
import type { CardGameCard } from '../../types/card-game.js';
import type { ForumPost } from '../../types/index.js';
import {
  copyCardGameState,
  drawTopCard,
  isHandEnabledFor,
  loadCardGameContext,
  assertCardActionOnHand,
} from './card-game-context.js';
import {
  assertCardGameTopicAccess,
  createCardGamePost,
  generatePlayPostContent,
} from './card-game-post.js';
import type { CardGameActionOutput } from './draw-card.usecase.js';
import { discardOrRecycleCard } from './decks.js';

export interface PlayCardDTO {
  campaignId: number;
  userId: number;
  deckId?: number;
  cardId?: string;
  targetUserId?: number;
  topicId?: number;
}

/**
 * Joue une carte :
 * - `cardId` fourni : jamais ignoré — la carte est validée dans la main source
 *   (la sienne, ou celle de la cible pour le MJ) avec son **rôle persisté**
 *   (handRoles) et le réglage activé de ce rôle ; un MJ ne peut pas jouer dans
 *   une main cible désactivée ;
 * - sans `cardId` : main activée selon le rôle **actuel** → erreur « carte
 *   requise » ; main désactivée selon le rôle actuel → tire et joue
 *   immédiatement.
 * Dans tous les cas la carte rejoint la défausse et une entrée d'historique
 * est créée (attribuée au propriétaire de la main). Le post éventuel indique
 * l'action et la carte.
 */
export class PlayCardUseCase {
  constructor(
    private readonly cardGameRepo: ICardGameRepository = cardGameRepository,
    private readonly campaignRepo: ICampaignRepository = campaignRepository,
    private readonly permissionService: CampaignPermissionService = campaignPermissionService,
    private readonly forumRepo: IForumRepository = forumRepository,
    private readonly userRepo: IUserRepository = userRepository,
    private readonly eventBus: IEventBus = domainEventBus,
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly rng: () => number = Math.random
  ) {}

  async execute(dto: PlayCardDTO): Promise<CardGameActionOutput> {
    const { campaign, record, isMj } = await loadCardGameContext(
      {
        campaignRepo: this.campaignRepo,
        cardGameRepo: this.cardGameRepo,
        permissionService: this.permissionService,
      },
      dto.campaignId,
      dto.userId,
      dto.deckId
    );

    const topic =
      dto.topicId !== undefined
        ? await assertCardGameTopicAccess(this.forumRepo, {
            topicId: dto.topicId,
            campaignId: dto.campaignId,
            userId: dto.userId,
          })
        : null;

    const state = copyCardGameState(record.state);
    const settings = record.settings;

    // Détermine la main source : la sienne, ou celle de la cible pour le MJ.
    let sourceUserId = dto.userId;
    const hasTarget = dto.targetUserId !== undefined && dto.targetUserId !== dto.userId;
    if (hasTarget) {
      if (!isMj) {
        throw new ForbiddenError("Seul le MJ peut jouer dans la main d'un autre membre");
      }
      const targetUserId = dto.targetUserId as number;
      const targetIsMj = await this.permissionService.hasMjRights(
        dto.campaignId,
        campaign.mjId,
        targetUserId
      );
      const targetIsParticipant =
        targetIsMj ||
        (await this.campaignRepo.isUserCampaignParticipant(dto.campaignId, targetUserId));
      if (!targetIsMj && !targetIsParticipant) {
        throw new ValidationError("Le membre ciblé n'appartient pas à cette campagne");
      }
      sourceUserId = targetUserId;
    }

    let card: CardGameCard;
    if (dto.cardId !== undefined) {
      // Jamais ignorer un cardId fourni : la main source est validée avec son
      // rôle persisté (handRoles) et le réglage activé de ce rôle.
      card = assertCardActionOnHand(state, settings, sourceUserId, dto.cardId);
    } else if (hasTarget) {
      throw new ValidationError('La carte à jouer est requise');
    } else if (isHandEnabledFor(settings, isMj)) {
      // Main activée selon le rôle actuel de l'appelant, sans cardId.
      throw new ValidationError('La carte à jouer est requise');
    } else {
      // Main désactivée selon le rôle actuel : tire et joue immédiatement.
      card = drawTopCard(state);
    }

    discardOrRecycleCard(state, record.settings, card.id, this.rng);

    const actorUser = await this.userRepo.findById(dto.userId);
    const actorUsername = actorUser?.username ?? 'Inconnu';
    let ownerUsername = actorUsername;
    if (sourceUserId !== dto.userId) {
      const ownerUser = await this.userRepo.findById(sourceUserId);
      ownerUsername = ownerUser?.username ?? 'Inconnu';
    }

    state.plays = [
      ...state.plays,
      {
        id: state.nextPlayId,
        userId: sourceUserId,
        username: ownerUsername,
        cardId: card.id,
        createdAt: this.now(),
        topicId: topic?.id ?? null,
        postId: null,
      },
    ];
    state.nextPlayId += 1;
    const playIndex = state.plays.length - 1;

    // Premier CAS AVANT la création du post : un conflit de version ne crée
    // ni post ni événement.
    const saved = await this.cardGameRepo.update(record.id, { state }, record.version);

    let post: ForumPost | null = null;
    if (topic) {
      post = await createCardGamePost(this.forumRepo, this.eventBus, {
        topic,
        campaignId: dto.campaignId,
        userId: dto.userId,
        content: generatePlayPostContent(
          actorUsername,
          card,
          sourceUserId !== dto.userId ? ownerUsername : undefined,
          record.name
        ),
      });

      // Second CAS best-effort : lier le postId dans l'historique sans faire
      // échouer une action déjà persistée (seul CardGameConflictError est avalé).
      try {
        state.plays[playIndex].postId = post.id;
        await this.cardGameRepo.update(saved.id, { state }, saved.version);
      } catch (error) {
        if (!(error instanceof CardGameConflictError)) {
          throw error;
        }
      }
    }

    return { card, post };
  }
}

export const playCardUseCase = new PlayCardUseCase();
