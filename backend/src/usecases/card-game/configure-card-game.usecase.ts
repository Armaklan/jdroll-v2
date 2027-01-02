import {
  ICardGameRepository,
  cardGameRepository,
} from '../../repositories/card-game.repository.js';
import { ICampaignRepository, campaignRepository } from '../../repositories/campaign.repository.js';
import {
  CampaignNotFoundError,
  ForbiddenError,
  ValidationError,
} from '../../errors/domain.errors.js';
import type {
  CardDeckType,
  CardGameCard,
  CardGameRecord,
  CardGameSettings,
  CardGameState,
} from '../../types/card-game.js';
import { buildDeck, createInitialState, shuffleCardIds, CustomCardInput } from './decks.js';

const ADMIN_PROFIL = 2;

export interface ConfigureCardDeckDTO {
  id?: number;
  name?: string;
  deckType: CardDeckType;
  customCards?: CustomCardInput[];
  handEnabled: boolean;
  playersHandPublic?: boolean;
  mjHandPublic?: boolean;
  isPrivate?: boolean;
  allowedUserIds?: number[];
  discardEnabled?: boolean;
}

interface ConfigureCardGameBaseDTO {
  campaignId: number;
  userId: number;
  userProfil: number;
}

export interface LegacyConfigureCardGameDTO extends ConfigureCardGameBaseDTO {
  name?: string;
  deckType: CardDeckType | null;
  customCards?: CustomCardInput[];
  playersHandEnabled: boolean;
  playersHandPublic: boolean;
  mjHandEnabled: boolean;
  mjHandPublic: boolean;
  decks?: undefined;
}

export interface MultiConfigureCardGameDTO extends ConfigureCardGameBaseDTO {
  decks: ConfigureCardDeckDTO[];
  name?: undefined;
  deckType?: undefined;
  customCards?: undefined;
  playersHandEnabled?: undefined;
  playersHandPublic?: undefined;
  mjHandEnabled?: undefined;
  mjHandPublic?: undefined;
}

export type ConfigureCardGameDTO = LegacyConfigureCardGameDTO | MultiConfigureCardGameDTO;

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

function copyState(state: CardGameState): CardGameState {
  return JSON.parse(JSON.stringify(state)) as CardGameState;
}

const MAX_DECK_NAME_LENGTH = 80;

function normalizeDeckName(name: string | undefined, fallback: string): string {
  if (name === undefined) return fallback;
  const trimmed = name.trim();
  if (!trimmed) {
    throw new ValidationError('Le nom du deck ne peut pas être vide');
  }
  if (trimmed.length > MAX_DECK_NAME_LENGTH) {
    throw new ValidationError(`Le nom du deck ne peut pas dépasser ${MAX_DECK_NAME_LENGTH} caractères`);
  }
  return trimmed;
}

interface PreparedDeck {
  input: ConfigureCardDeckDTO;
  existing: CardGameRecord | null;
  name: string;
  settings: CardGameSettings;
  state: CardGameState;
}

/**
 * Configuration des decks d'une campagne (MJ propriétaire ou administrateur).
 * Le contrat legacy mono-deck est conservé ; le contrat `decks` permet de
 * créer/modifier/supprimer une collection sans réinitialiser les decks inchangés.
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

    // Un instantané unique sert au contrôle ACL, aux validations et aux CAS.
    // Toute modification concurrente ultérieure provoque un conflit de version.
    const existingRecords = await this.cardGameRepo.findAllByCampaignId(dto.campaignId);

    if (isAdmin && !isOwner) {
      const hasPrivateDeckOutsideAcl = existingRecords.some((record) =>
        record.settings.isPrivate === true &&
        !(record.settings.allowedUserIds ?? []).includes(dto.userId)
      );
      if (hasPrivateDeckOutsideAcl) {
        throw new ForbiddenError('Vous ne pouvez pas configurer des decks privés auxquels vous n’avez pas accès');
      }
    }

    if (dto.decks !== undefined) {
      return this.executeMultiDeck(dto, campaign.mjId, existingRecords);
    }
    return this.executeLegacy(dto, existingRecords);
  }

  /** Ancienne configuration mono-deck, refusée si elle devient ambiguë. */
  private async executeLegacy(
    dto: LegacyConfigureCardGameDTO,
    existingRecords: CardGameRecord[]
  ): Promise<ConfigureCardGameResult> {
    if (existingRecords.length > 1) {
      throw new ValidationError('Plusieurs decks sont configurés : utilisez le contrat multi-decks avec deckId');
    }
    const existing = existingRecords[0] ?? null;

    if (dto.deckType === null) {
      if (existing) {
        await this.cardGameRepo.deleteByCampaignId(dto.campaignId);
      }
      return { configured: false };
    }

    const name = normalizeDeckName(dto.name, existing?.name ?? 'Sans nom 1');

    // Les anciens appelants pilotent les réglages MJ/joueurs séparés ; les
    // nouveaux champs ci-dessous sont seulement préservés s'ils existent déjà.
    const settings: CardGameSettings = {
      playersHandEnabled: dto.playersHandEnabled,
      playersHandPublic: dto.playersHandPublic,
      mjHandEnabled: dto.mjHandEnabled,
      mjHandPublic: dto.mjHandPublic,
    };
    // Un ancien client ne connaît pas les nouveaux réglages : il ne doit ni
    // rendre public un deck privé, ni effacer son ACL ou réactiver sa défausse.
    // handEnabled reste volontairement undefined : les flags legacy redeviennent
    // autoritaires et le repository repasse hand_enabled à NULL.
    if (existing?.settings.isPrivate !== undefined) {
      settings.isPrivate = existing.settings.isPrivate;
    }
    if (existing?.settings.allowedUserIds !== undefined) {
      settings.allowedUserIds = [...existing.settings.allowedUserIds];
    }
    if (existing?.settings.discardEnabled !== undefined) {
      settings.discardEnabled = existing.settings.discardEnabled;
    }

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
        name,
        deckType: dto.deckType,
        settings,
        state,
      });
    } else {
      await this.cardGameRepo.update(
        existing.id,
        { name, deckType: dto.deckType, settings, state },
        existing.version
      );
    }

    return { configured: true };
  }

  private async executeMultiDeck(
    dto: MultiConfigureCardGameDTO,
    campaignMjId: number,
    existingRecords: CardGameRecord[]
  ): Promise<ConfigureCardGameResult> {
    const existingById = new Map(existingRecords.map((record) => [record.id, record]));
    const inputIds = dto.decks
      .map((deck) => deck.id)
      .filter((id): id is number => id !== undefined);

    if (new Set(inputIds).size !== inputIds.length) {
      throw new ValidationError('Un même deck ne peut pas apparaître plusieurs fois dans la configuration');
    }
    for (const id of inputIds) {
      if (!existingById.has(id)) {
        throw new ValidationError(`Le deck ${id} n'appartient pas à cette campagne`);
      }
    }

    const participants = await this.campaignRepo.findCampaignParticipants(dto.campaignId);
    const participantIds = new Set(participants.map((participant) => participant.id));

    // Toutes les validations et constructions sont effectuées avant la première
    // écriture afin qu'une entrée invalide ne modifie aucun deck.
    const prepared: PreparedDeck[] = dto.decks.map((input, deckIndex) => {
      const existing = input.id === undefined ? null : existingById.get(input.id) ?? null;
      const name = normalizeDeckName(input.name, existing?.name ?? `Sans nom ${deckIndex + 1}`);
      const allowedUserIds = [...new Set(input.allowedUserIds ?? [])];
      for (const userId of allowedUserIds) {
        if (userId !== campaignMjId && !participantIds.has(userId)) {
          throw new ValidationError(`Le joueur ${userId} n'appartient pas à cette campagne`);
        }
      }

      const handEnabled = input.handEnabled;
      const settings: CardGameSettings = {
        // Les anciennes colonnes restent synchronisées pour les anciens clients.
        playersHandEnabled: handEnabled,
        playersHandPublic: input.playersHandPublic ?? false,
        mjHandEnabled: handEnabled,
        mjHandPublic: input.mjHandPublic ?? false,
        handEnabled,
        isPrivate: input.isPrivate ?? false,
        allowedUserIds: allowedUserIds.filter((userId) => userId !== campaignMjId),
        discardEnabled: input.discardEnabled !== false,
      };

      const customCards =
        input.deckType === 'custom' && input.customCards === undefined && existing?.deckType === 'custom'
          ? existing.state.cards.map((card) => ({ label: card.label, imageUrl: card.imageUrl ?? '' }))
          : input.customCards;

      const deckChanged =
        !existing ||
        existing.deckType !== input.deckType ||
        (input.deckType === 'custom' && !sameCardDefinitions(existing.state.cards, customCards ?? []));

      let state: CardGameState;
      if (deckChanged) {
        state = createInitialState(buildDeck(input.deckType, customCards), this.rng);
      } else {
        state = copyState(existing.state);
        const hadDiscard = existing.settings.discardEnabled !== false;
        if (hadDiscard && settings.discardEnabled === false && state.discardPile.length > 0) {
          state.drawPile = shuffleCardIds([...state.drawPile, ...state.discardPile], this.rng);
          state.discardPile = [];
        }
      }

      return { input, existing, name, settings, state };
    });

    for (const deck of prepared) {
      if (deck.existing) {
        await this.cardGameRepo.update(
          deck.existing.id,
          { name: deck.name, deckType: deck.input.deckType, settings: deck.settings, state: deck.state },
          deck.existing.version
        );
      } else {
        await this.cardGameRepo.create({
          campaignId: dto.campaignId,
          name: deck.name,
          deckType: deck.input.deckType,
          settings: deck.settings,
          state: deck.state,
        });
      }
    }

    const retainedIds = new Set(inputIds);
    for (const existing of existingRecords) {
      if (!retainedIds.has(existing.id)) {
        await this.cardGameRepo.deleteById(existing.id, dto.campaignId);
      }
    }

    return { configured: dto.decks.length > 0 };
  }
}

export const configureCardGameUseCase = new ConfigureCardGameUseCase();
