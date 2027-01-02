import {
  ICardGameRepository,
  cardGameRepository,
} from '../../repositories/card-game.repository.js';
import { ICampaignRepository, campaignRepository } from '../../repositories/campaign.repository.js';
import {
  CampaignPermissionService,
  campaignPermissionService,
} from '../../services/campaign-permission.service.js';
import { ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
import { copyCardGameState, isDiscardEnabled, loadCardGameContext } from './card-game-context.js';
import { shuffleCardIds } from './decks.js';
import type { CardGameActionOutput } from './draw-card.usecase.js';

export interface ShuffleDiscardDTO {
  campaignId: number;
  userId: number;
  deckId?: number;
}

/**
 * Mélange la défausse (MJ uniquement) : replace toutes les cartes de la
 * défausse dans la pioche et mélange l'ensemble. N'efface pas l'historique
 * des cartes jouées ni les mains.
 */
export class ShuffleDiscardUseCase {
  constructor(
    private readonly cardGameRepo: ICardGameRepository = cardGameRepository,
    private readonly campaignRepo: ICampaignRepository = campaignRepository,
    private readonly permissionService: CampaignPermissionService = campaignPermissionService,
    private readonly rng: () => number = Math.random
  ) {}

  async execute(dto: ShuffleDiscardDTO): Promise<CardGameActionOutput> {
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

    if (!isMj) {
      throw new ForbiddenError('Seul le MJ peut mélanger la défausse');
    }
    if (!isDiscardEnabled(record.settings)) {
      throw new ValidationError('Ce deck n\'a pas de défausse');
    }

    const state = copyCardGameState(record.state);
    state.drawPile = shuffleCardIds([...state.drawPile, ...state.discardPile], this.rng);
    state.discardPile = [];

    await this.cardGameRepo.update(record.id, { state }, record.version);

    return { card: null, post: null };
  }
}

export const shuffleDiscardUseCase = new ShuffleDiscardUseCase();
