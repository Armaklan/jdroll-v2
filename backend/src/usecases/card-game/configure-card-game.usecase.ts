import {
  ICardGameRepository,
  cardGameRepository,
} from '../../repositories/card-game.repository.js';
import { ICampaignRepository, campaignRepository } from '../../repositories/campaign.repository.js';
import {
  CampaignNotFoundError,
  ForbiddenError,
} from '../../errors/domain.errors.js';
import type {
  CardDeckType,
  CardGameCard,
  CardGameSettings,
  CardGameState,
} from '../../types/card-game.js';
import { buildDeck, createInitialState, CustomCardInput } from './decks.js';

const ADMIN_PROFIL = 2;

export interface ConfigureCardGameDTO {
  campaignId: number;
  userId: number;
  userProfil: number;
  deckType: CardDeckType | null;
  customCards?: CustomCardInput[];
  playersHandEnabled: boolean;
  playersHandPublic: boolean;
  mjHandEnabled: boolean;
  mjHandPublic: boolean;
}

export interface ConfigureCardGameResult {
  configured: boolean;
}

function sameCardDefinitions(cards: CardGameCard[], customCards: CustomCardInput[]): boolean {
  if (cards.length !== customCards.length) {
    return false;
  }
  return cards.every(
    (card, index) =>
      card.label === customCards[index].label.trim() &&
      (card.imageUrl ?? '') === customCards[index].imageUrl.trim()
  );
}

/**
 * Configuration du Jeu de cartes d'une campagne (réservée au MJ propriétaire
 * ou à un administrateur profil 2) :
 * - `deckType: null` supprime l'association ;
 * - changer de deck (ou les cartes d'un deck custom) réinitialise
 *   pioche/mains/défausse/historique ;
 * - changer uniquement les réglages de mains/visibilité préserve l'état.
 */
export class ConfigureCardGameUseCase {
  constructor(
    private readonly cardGameRepo: ICardGameRepository = cardGameRepository,
    private readonly campaignRepo: ICampaignRepository = campaignRepository,
    private readonly rng: () => number = Math.random
  ) {}

  async execute(dto: ConfigureCardGameDTO): Promise<ConfigureCardGameResult> {
    const campaign = await this.campaignRepo.findById(dto.campaignId);
    if (!campaign) {
      throw new CampaignNotFoundError(`La campagne avec l'identifiant ${dto.campaignId} n'existe pas`);
    }

    const isOwner = campaign.mjId === dto.userId;
    const isAdmin = dto.userProfil === ADMIN_PROFIL;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('Seul le MJ propriétaire ou un administrateur peut configurer le jeu de cartes');
    }

    if (dto.deckType === null) {
      await this.cardGameRepo.deleteByCampaignId(dto.campaignId);
      return { configured: false };
    }

    const settings: CardGameSettings = {
      playersHandEnabled: dto.playersHandEnabled,
      playersHandPublic: dto.playersHandPublic,
      mjHandEnabled: dto.mjHandEnabled,
      mjHandPublic: dto.mjHandPublic,
    };

    const existing = await this.cardGameRepo.findByCampaignId(dto.campaignId);

    // Pour un deck custom, des cartes non fournies sont reprises de l'existant.
    const customCards =
      dto.deckType === 'custom' && dto.customCards === undefined && existing?.deckType === 'custom'
        ? existing.state.cards.map((card) => ({ label: card.label, imageUrl: card.imageUrl ?? '' }))
        : dto.customCards;

    const deckChanged =
      !existing ||
      existing.deckType !== dto.deckType ||
      (dto.deckType === 'custom' && !sameCardDefinitions(existing.state.cards, customCards ?? []));

    let state: CardGameState;
    if (deckChanged) {
      const cards = buildDeck(dto.deckType, customCards);
      state = createInitialState(cards, this.rng);
    } else {
      state = existing.state;
    }

    if (!existing) {
      await this.cardGameRepo.create({
        campaignId: dto.campaignId,
        deckType: dto.deckType,
        settings,
        state,
      });
    } else {
      await this.cardGameRepo.update(
        existing.id,
        { deckType: dto.deckType, settings, state },
        existing.version
      );
    }

    return { configured: true };
  }
}

export const configureCardGameUseCase = new ConfigureCardGameUseCase();
