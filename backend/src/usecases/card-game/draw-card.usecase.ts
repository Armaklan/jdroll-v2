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
import { CardGameConflictError } from '../../errors/domain.errors.js';
import type { CardGameCard } from '../../types/card-game.js';
import type { ForumPost } from '../../types/index.js';
import {
  copyCardGameState,
  drawTopCard,
  isHandEnabledFor,
  loadCardGameContext,
} from './card-game-context.js';
import { discardOrRecycleCard } from './decks.js';
import {
  assertCardGameTopicAccess,
  createCardGamePost,
  generateDrawPostContent,
  generatePlayPostContent,
} from './card-game-post.js';

export interface DrawCardDTO {
  campaignId: number;
  userId: number;
  deckId?: number;
  topicId?: number;
}

export interface CardGameActionOutput {
  card: CardGameCard | null;
  post: ForumPost | null;
}

/**
 * Pioche une carte :
 * - main activée pour l'appelant : la carte rejoint sa main (rôle persisté
 *   renseigné dans handRoles) ; le post éventuel annonce « X a pioché une
 *   carte » sans révéler la carte ;
 * - main désactivée : la carte est tirée et jouée immédiatement (défausse +
 *   historique) ; le post éventuel révèle la carte.
 *
 * Avec topicId, le premier CAS de l'état est effectué AVANT la création du
 * post (un conflit ne crée ni post ni événement), puis le postId est lié dans
 * l'historique par un second CAS best-effort.
 */
export class DrawCardUseCase {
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

  async execute(dto: DrawCardDTO): Promise<CardGameActionOutput> {
    const { record, isMj } = await loadCardGameContext(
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
    const handEnabled = isHandEnabledFor(record.settings, isMj);

    const card = drawTopCard(state);

    const user = await this.userRepo.findById(dto.userId);
    const username = user?.username ?? 'Inconnu';

    let playIndex: number | null = null;
    if (handEnabled) {
      const key = String(dto.userId);
      state.hands[key] = [...(state.hands[key] ?? []), card.id];
      // Historique du rôle de la main, renseigné au tirage selon le rôle actuel.
      state.handRoles = { ...(state.handRoles ?? {}), [key]: isMj ? 'mj' : 'player' };
    } else {
      discardOrRecycleCard(state, record.settings, card.id, this.rng);
      state.plays = [
        ...state.plays,
        {
          id: state.nextPlayId,
          userId: dto.userId,
          username,
          cardId: card.id,
          createdAt: this.now(),
          topicId: topic?.id ?? null,
          postId: null,
        },
      ];
      state.nextPlayId += 1;
      playIndex = state.plays.length - 1;
    }

    // Premier CAS AVANT la création du post : un conflit de version ne crée
    // ni post ni événement.
    const saved = await this.cardGameRepo.update(record.id, { state }, record.version);

    let post: ForumPost | null = null;
    if (topic) {
      post = await createCardGamePost(this.forumRepo, this.eventBus, {
        topic,
        campaignId: dto.campaignId,
        userId: dto.userId,
        content: handEnabled
          ? generateDrawPostContent(username, record.name)
          : generatePlayPostContent(username, card, undefined, record.name),
      });

      if (playIndex !== null) {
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
    }

    return { card, post };
  }
}

export const drawCardUseCase = new DrawCardUseCase();
