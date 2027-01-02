import {
  ICardGameRepository,
  cardGameRepository,
} from '../../repositories/card-game.repository.js';
import { ICampaignRepository, campaignRepository } from '../../repositories/campaign.repository.js';
import {
  CampaignPermissionService,
  campaignPermissionService,
} from '../../services/campaign-permission.service.js';
import { ForbiddenError } from '../../errors/domain.errors.js';
import {
  assertCardActionOnHand,
  copyCardGameState,
  loadCardGameContext,
} from './card-game-context.js';
import type { CardGameActionOutput } from './draw-card.usecase.js';
import { discardOrRecycleCard } from './decks.js';

export interface DiscardCardDTO {
  campaignId: number;
  userId: number;
  deckId?: number;
  cardId: string;
  targetUserId?: number;
}

/**
 * Défausse une carte : la carte quitte la main de l'appelant (ou de la cible
 * pour le MJ) et rejoint la défausse. La main source est validée avec son rôle
 * persisté et son réglage activé. Ne crée ni historique de carte jouée ni post.
 */
export class DiscardCardUseCase {
  constructor(
    private readonly cardGameRepo: ICardGameRepository = cardGameRepository,
    private readonly campaignRepo: ICampaignRepository = campaignRepository,
    private readonly permissionService: CampaignPermissionService = campaignPermissionService,
    private readonly rng: () => number = Math.random
  ) {}

  async execute(dto: DiscardCardDTO): Promise<CardGameActionOutput> {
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

    let sourceUserId = dto.userId;
    if (dto.targetUserId !== undefined && dto.targetUserId !== dto.userId) {
      if (!isMj) {
        throw new ForbiddenError("Seul le MJ peut défausser dans la main d'un autre membre");
      }
      sourceUserId = dto.targetUserId;
    }

    const state = copyCardGameState(record.state);
    const card = assertCardActionOnHand(state, record.settings, sourceUserId, dto.cardId);
    discardOrRecycleCard(state, record.settings, card.id, this.rng);

    await this.cardGameRepo.update(record.id, { state }, record.version);

    return { card, post: null };
  }
}

export const discardCardUseCase = new DiscardCardUseCase();
