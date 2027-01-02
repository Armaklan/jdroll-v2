import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { CardGameQueries, cardGameQueries } from '../queries/card-game.queries.js';
import {
  ConfigureCardGameUseCase,
  configureCardGameUseCase,
} from '../usecases/card-game/configure-card-game.usecase.js';
import { DrawCardUseCase, drawCardUseCase } from '../usecases/card-game/draw-card.usecase.js';
import { PlayCardUseCase, playCardUseCase } from '../usecases/card-game/play-card.usecase.js';
import { DiscardCardUseCase, discardCardUseCase } from '../usecases/card-game/discard-card.usecase.js';
import {
  ShuffleDiscardUseCase,
  shuffleDiscardUseCase,
} from '../usecases/card-game/shuffle-discard.usecase.js';
import { FeatureFlipService, featureFlipService } from '../usecases/feature/feature-flip.service.js';
import {
  CampaignNotFoundError,
  CardGameConflictError,
  CardGameNotFoundError,
  DomainError,
  ForbiddenError,
  TopicNotFoundError,
  UserNotFoundError,
} from '../errors/domain.errors.js';
import { isValidCardImageUrl } from '../utils/card-game-image.js';

/** Feature flip global conditionnant toutes les routes du Jeu de cartes. */
export const CARD_GAMES_FEATURE = 'card-games';

const campaignParamsSchema = z.object({
  campaignId: z.coerce.number().int().positive(),
});

const customCardSchema = z.object({
  label: z.string().trim().min(1),
  imageUrl: z
    .string()
    .trim()
    .min(1)
    .refine(isValidCardImageUrl, "L'image doit être une URL HTTP(S) valide ou un chemin local sûr (/files/..., /api/card-images/...)"),
});

const legacyConfigureBodySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  deckType: z.enum(['32', '54', 'tarot', 'custom']).nullable(),
  customCards: z.array(customCardSchema).max(200).optional(),
  playersHandEnabled: z.boolean(),
  playersHandPublic: z.boolean(),
  mjHandEnabled: z.boolean(),
  mjHandPublic: z.boolean(),
});

const configureDeckSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  deckType: z.enum(['32', '54', 'tarot', 'custom']),
  customCards: z.array(customCardSchema).max(200).optional(),
  handEnabled: z.boolean(),
  playersHandPublic: z.boolean().optional(),
  mjHandPublic: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
  allowedUserIds: z.array(z.number().int().positive()).optional(),
  discardEnabled: z.boolean().optional(),
});

const configureBodySchema = z.union([
  z.object({ decks: z.array(configureDeckSchema) }),
  legacyConfigureBodySchema,
]);

const drawBodySchema = z
  .object({
    deckId: z.number().int().positive().optional(),
    topicId: z.number().int().positive().optional(),
  })
  .optional();

const playBodySchema = z
  .object({
    deckId: z.number().int().positive().optional(),
    cardId: z.string().min(1).optional(),
    targetUserId: z.number().int().positive().optional(),
    topicId: z.number().int().positive().optional(),
  })
  .optional();

const discardBodySchema = z.object({
  deckId: z.number().int().positive().optional(),
  cardId: z.string().min(1),
  targetUserId: z.number().int().positive().optional(),
});

const shuffleBodySchema = z.object({
  deckId: z.number().int().positive().optional(),
}).passthrough().optional();

export class CardGameController {
  constructor(
    private readonly queries: CardGameQueries = cardGameQueries,
    private readonly configureUseCase: ConfigureCardGameUseCase = configureCardGameUseCase,
    private readonly drawUseCase: DrawCardUseCase = drawCardUseCase,
    private readonly playUseCase: PlayCardUseCase = playCardUseCase,
    private readonly discardUseCase: DiscardCardUseCase = discardCardUseCase,
    private readonly shuffleUseCase: ShuffleDiscardUseCase = shuffleDiscardUseCase,
    private readonly featureFlip: FeatureFlipService = featureFlipService
  ) {}

  private handleError(error: unknown, reply: FastifyReply) {
    if (error instanceof ForbiddenError) {
      return reply.status(403).send({ error: error.message });
    }
    if (
      error instanceof CardGameNotFoundError ||
      error instanceof CampaignNotFoundError ||
      error instanceof TopicNotFoundError ||
      error instanceof UserNotFoundError
    ) {
      return reply.status(404).send({ error: error.message });
    }
    if (error instanceof CardGameConflictError) {
      return reply.status(409).send({ error: error.message });
    }
    if (error instanceof DomainError) {
      return reply.status(400).send({ error: error.message });
    }
    throw error;
  }

  /**
   * Vérifie le feature flip global sur chaque route : 403 si inactif.
   * Retourne true si la requête peut continuer, false si la réponse 403 a été envoyée.
   */
  private async checkFeatureFlag(reply: FastifyReply): Promise<boolean> {
    if (!(await this.featureFlip.isEnabled(CARD_GAMES_FEATURE))) {
      reply.status(403).send({ error: "La fonctionnalité Jeu de cartes n'est pas activée" });
      return false;
    }
    return true;
  }

  private parseCampaignId(request: FastifyRequest, reply: FastifyReply): number | null {
    const paramsResult = campaignParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      reply.status(400).send({ error: 'Identifiant de campagne invalide', details: paramsResult.error.format() });
      return null;
    }
    return paramsResult.data.campaignId;
  }

  /**
   * GET /api/campaigns/:campaignId/card-game
   */
  async getGame(request: FastifyRequest, reply: FastifyReply) {
    if (!(await this.checkFeatureFlag(reply))) return;
    const campaignId = this.parseCampaignId(request, reply);
    if (campaignId === null) return;

    try {
      const game = await this.queries.getCardGameView(campaignId, request.user.id, request.user.profil);
      return reply.status(200).send({ game });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  /**
   * PUT /api/campaigns/:campaignId/card-game
   */
  async configure(request: FastifyRequest, reply: FastifyReply) {
    if (!(await this.checkFeatureFlag(reply))) return;
    const campaignId = this.parseCampaignId(request, reply);
    if (campaignId === null) return;

    const bodyResult = configureBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Corps de requête invalide', details: bodyResult.error.format() });
    }

    try {
      if ('decks' in bodyResult.data) {
        await this.configureUseCase.execute({
          campaignId,
          userId: request.user.id,
          userProfil: request.user.profil,
          decks: bodyResult.data.decks,
        });
      } else {
        await this.configureUseCase.execute({
          campaignId,
          userId: request.user.id,
          userProfil: request.user.profil,
          ...(bodyResult.data.name !== undefined ? { name: bodyResult.data.name } : {}),
          deckType: bodyResult.data.deckType,
          customCards: bodyResult.data.customCards,
          playersHandEnabled: bodyResult.data.playersHandEnabled,
          playersHandPublic: bodyResult.data.playersHandPublic,
          mjHandEnabled: bodyResult.data.mjHandEnabled,
          mjHandPublic: bodyResult.data.mjHandPublic,
        });
      }
      const game = await this.queries.getCardGameView(campaignId, request.user.id, request.user.profil);
      return reply.status(200).send({ game });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  /**
   * POST /api/campaigns/:campaignId/card-game/draw
   */
  async draw(request: FastifyRequest, reply: FastifyReply) {
    if (!(await this.checkFeatureFlag(reply))) return;
    const campaignId = this.parseCampaignId(request, reply);
    if (campaignId === null) return;

    const bodyResult = drawBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Corps de requête invalide', details: bodyResult.error.format() });
    }

    try {
      const result = await this.drawUseCase.execute({
        campaignId,
        userId: request.user.id,
        ...(bodyResult.data?.deckId !== undefined ? { deckId: bodyResult.data.deckId } : {}),
        topicId: bodyResult.data?.topicId,
      });
      const game = await this.queries.getCardGameView(campaignId, request.user.id, request.user.profil);
      return reply.status(200).send({ game, card: result.card, post: result.post });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  /**
   * POST /api/campaigns/:campaignId/card-game/play
   */
  async play(request: FastifyRequest, reply: FastifyReply) {
    if (!(await this.checkFeatureFlag(reply))) return;
    const campaignId = this.parseCampaignId(request, reply);
    if (campaignId === null) return;

    const bodyResult = playBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Corps de requête invalide', details: bodyResult.error.format() });
    }

    try {
      const result = await this.playUseCase.execute({
        campaignId,
        userId: request.user.id,
        ...(bodyResult.data?.deckId !== undefined ? { deckId: bodyResult.data.deckId } : {}),
        cardId: bodyResult.data?.cardId,
        targetUserId: bodyResult.data?.targetUserId,
        topicId: bodyResult.data?.topicId,
      });
      const game = await this.queries.getCardGameView(campaignId, request.user.id, request.user.profil);
      return reply.status(200).send({ game, card: result.card, post: result.post });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  /**
   * POST /api/campaigns/:campaignId/card-game/discard
   */
  async discard(request: FastifyRequest, reply: FastifyReply) {
    if (!(await this.checkFeatureFlag(reply))) return;
    const campaignId = this.parseCampaignId(request, reply);
    if (campaignId === null) return;

    const bodyResult = discardBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Corps de requête invalide', details: bodyResult.error.format() });
    }

    try {
      const result = await this.discardUseCase.execute({
        campaignId,
        userId: request.user.id,
        ...(bodyResult.data.deckId !== undefined ? { deckId: bodyResult.data.deckId } : {}),
        cardId: bodyResult.data.cardId,
        targetUserId: bodyResult.data.targetUserId,
      });
      const game = await this.queries.getCardGameView(campaignId, request.user.id, request.user.profil);
      return reply.status(200).send({ game, card: result.card, post: result.post });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  /**
   * POST /api/campaigns/:campaignId/card-game/shuffle-discard
   */
  async shuffleDiscard(request: FastifyRequest, reply: FastifyReply) {
    if (!(await this.checkFeatureFlag(reply))) return;
    const campaignId = this.parseCampaignId(request, reply);
    if (campaignId === null) return;

    const bodyResult = shuffleBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Corps de requête invalide', details: bodyResult.error.format() });
    }

    try {
      const result = await this.shuffleUseCase.execute({
        campaignId,
        userId: request.user.id,
        ...(bodyResult.data?.deckId !== undefined ? { deckId: bodyResult.data.deckId } : {}),
      });
      const game = await this.queries.getCardGameView(campaignId, request.user.id, request.user.profil);
      return reply.status(200).send({ game, card: result.card, post: result.post });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  registerRoutes(app: FastifyInstance) {
    app.get('/api/campaigns/:campaignId/card-game', { preHandler: [app.authenticate] }, (req, rep) =>
      this.getGame(req, rep)
    );
    app.put('/api/campaigns/:campaignId/card-game', { preHandler: [app.authenticate] }, (req, rep) =>
      this.configure(req, rep)
    );
    app.post('/api/campaigns/:campaignId/card-game/draw', { preHandler: [app.authenticate] }, (req, rep) =>
      this.draw(req, rep)
    );
    app.post('/api/campaigns/:campaignId/card-game/play', { preHandler: [app.authenticate] }, (req, rep) =>
      this.play(req, rep)
    );
    app.post('/api/campaigns/:campaignId/card-game/discard', { preHandler: [app.authenticate] }, (req, rep) =>
      this.discard(req, rep)
    );
    app.post('/api/campaigns/:campaignId/card-game/shuffle-discard', { preHandler: [app.authenticate] }, (req, rep) =>
      this.shuffleDiscard(req, rep)
    );
  }
}

export const cardGameController = new CardGameController();

export async function cardGameRoutes(app: FastifyInstance) {
  cardGameController.registerRoutes(app);
}
