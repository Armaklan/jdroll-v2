import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { FeedbackQueries, feedbackQueries } from '../queries/feedback.queries.js';
import { CreateFeedbackUseCase, createFeedbackUseCase } from '../usecases/feedback/create-feedback.usecase.js';
import {
  CreateFeedbackCommentUseCase,
  createFeedbackCommentUseCase,
} from '../usecases/feedback/create-feedback-comment.usecase.js';
import { UpdateFeedbackUseCase, updateFeedbackUseCase } from '../usecases/feedback/update-feedback.usecase.js';
import { VoteFeedbackUseCase, voteFeedbackUseCase } from '../usecases/feedback/vote-feedback.usecase.js';
import {
  UpdateFeedbackStatusUseCase,
  updateFeedbackStatusUseCase,
} from '../usecases/feedback/update-feedback-status.usecase.js';
import {
  UpdateQuickFeedbackTagsUseCase,
  updateQuickFeedbackTagsUseCase,
} from '../usecases/feedback/update-quick-feedback-tags.usecase.js';
import {
  DomainError,
  FeedbackAlreadyVotedError,
  FeedbackNotFoundError,
  ForbiddenError,
} from '../errors/domain.errors.js';
import { FEEDBACK_STATUSES } from '../types/index.js';

const idParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const listQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  tags: z.string().max(500).optional(),
  sort: z.enum(['recent', 'votes']).optional(),
  includeClosed: z.enum(['true', 'false']).optional(),
});

const feedbackBodySchema = z.object({
  title: z.string().trim().min(1, 'Le titre est obligatoire').max(500),
  description: z.string().min(1, 'La description est obligatoire').max(100000),
  tags: z.array(z.string().trim().min(1).max(50)).min(1).max(10),
});

const commentBodySchema = z.object({
  content: z.string().min(1, 'Le commentaire est obligatoire').max(10000),
});

const statusBodySchema = z.object({
  status: z.enum(FEEDBACK_STATUSES),
});

const quickTagsBodySchema = z.object({
  tagIds: z.array(z.number().int().positive()).max(100),
});

function parseTagIds(value?: string): number[] | null {
  if (!value) return [];
  if (!/^\d+(?:,\d+)*$/.test(value)) return null;
  const ids = value.split(',').map(Number);
  return ids.every((id) => Number.isSafeInteger(id) && id > 0) ? [...new Set(ids)] : null;
}

export class FeedbackController {
  constructor(
    private readonly queries: FeedbackQueries = feedbackQueries,
    private readonly createUseCase: CreateFeedbackUseCase = createFeedbackUseCase,
    private readonly updateUseCase: UpdateFeedbackUseCase = updateFeedbackUseCase,
    private readonly voteUseCase: VoteFeedbackUseCase = voteFeedbackUseCase,
    private readonly statusUseCase: UpdateFeedbackStatusUseCase = updateFeedbackStatusUseCase,
    private readonly quickTagsUseCase: UpdateQuickFeedbackTagsUseCase = updateQuickFeedbackTagsUseCase,
    private readonly commentUseCase: CreateFeedbackCommentUseCase = createFeedbackCommentUseCase
  ) {}

  private handleError(error: unknown, reply: FastifyReply) {
    if (error instanceof FeedbackNotFoundError) {
      return reply.status(404).send({ error: error.message });
    }
    if (error instanceof FeedbackAlreadyVotedError) {
      return reply.status(409).send({ error: error.message });
    }
    if (error instanceof ForbiddenError) {
      return reply.status(403).send({ error: error.message });
    }
    if (error instanceof DomainError) {
      return reply.status(400).send({ error: error.message });
    }
    throw error;
  }

  async listFeedback(request: FastifyRequest, reply: FastifyReply) {
    const queryResult = listQuerySchema.safeParse(request.query);
    if (!queryResult.success) {
      return reply.status(400).send({ error: 'Paramètres de liste invalides', details: queryResult.error.format() });
    }
    const tagIds = parseTagIds(queryResult.data.tags);
    if (!tagIds) {
      return reply.status(400).send({ error: 'Filtre de tags invalide' });
    }

    try {
      const feedbacks = await this.queries.listFeedbacks(request.user.id, {
        search: queryResult.data.search || '',
        tagIds,
        sort: queryResult.data.sort || 'recent',
        includeClosed: queryResult.data.includeClosed === 'true',
      });
      return reply.status(200).send({ feedbacks });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async getFeedback(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = idParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: 'Identifiant de feedback invalide' });
    }
    try {
      const feedback = await this.queries.getFeedback(paramsResult.data.id, request.user.id);
      return reply.status(200).send({ feedback });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async createFeedback(request: FastifyRequest, reply: FastifyReply) {
    const bodyResult = feedbackBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Corps de requête invalide', details: bodyResult.error.format() });
    }
    try {
      const feedback = await this.createUseCase.execute({
        userId: request.user.id,
        ...bodyResult.data,
      });
      return reply.status(201).send({ feedback });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async updateFeedback(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = idParamsSchema.safeParse(request.params);
    const bodyResult = feedbackBodySchema.safeParse(request.body);
    if (!paramsResult.success || !bodyResult.success) {
      return reply.status(400).send({ error: 'Requête de modification invalide' });
    }
    try {
      const feedback = await this.updateUseCase.execute({
        id: paramsResult.data.id,
        requesterId: request.user.id,
        requesterProfil: request.user.profil,
        ...bodyResult.data,
      });
      return reply.status(200).send({ feedback });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async voteFeedback(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = idParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: 'Identifiant de feedback invalide' });
    }
    try {
      const feedback = await this.voteUseCase.execute({
        feedbackId: paramsResult.data.id,
        userId: request.user.id,
      });
      return reply.status(200).send({ feedback });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async updateFeedbackStatus(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = idParamsSchema.safeParse(request.params);
    const bodyResult = statusBodySchema.safeParse(request.body);
    if (!paramsResult.success || !bodyResult.success) {
      return reply.status(400).send({ error: 'Changement de statut invalide' });
    }
    try {
      const feedback = await this.statusUseCase.execute({
        id: paramsResult.data.id,
        requesterId: request.user.id,
        requesterProfil: request.user.profil,
        status: bodyResult.data.status,
      });
      return reply.status(200).send({ feedback });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async listComments(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = idParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: 'Identifiant de feedback invalide' });
    }
    try {
      const comments = await this.queries.getComments(paramsResult.data.id, request.user.id);
      return reply.status(200).send({ comments });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async createComment(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = idParamsSchema.safeParse(request.params);
    const bodyResult = commentBodySchema.safeParse(request.body);
    if (!paramsResult.success || !bodyResult.success) {
      return reply.status(400).send({ error: 'Commentaire invalide' });
    }
    try {
      const comment = await this.commentUseCase.execute({
        feedbackId: paramsResult.data.id,
        userId: request.user.id,
        content: bodyResult.data.content,
      });
      return reply.status(201).send({ comment });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async listTags(_request: FastifyRequest, reply: FastifyReply) {
    try {
      const tags = await this.queries.listTags();
      return reply.status(200).send({ tags });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  async updateQuickTags(request: FastifyRequest, reply: FastifyReply) {
    const bodyResult = quickTagsBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: 'Liste de tags rapides invalide' });
    }
    try {
      const tags = await this.quickTagsUseCase.execute({
        requesterProfil: request.user.profil,
        tagIds: bodyResult.data.tagIds,
      });
      return reply.status(200).send({ tags });
    } catch (error) {
      return this.handleError(error, reply);
    }
  }

  registerRoutes(app: FastifyInstance) {
    app.get('/api/feedback', { preHandler: [app.authenticate] }, (req, rep) => this.listFeedback(req, rep));
    app.post('/api/feedback', { preHandler: [app.authenticate] }, (req, rep) => this.createFeedback(req, rep));
    app.get('/api/feedback/tags', { preHandler: [app.authenticate] }, (req, rep) => this.listTags(req, rep));
    app.put(
      '/api/feedback/tags/quick-access',
      { preHandler: [app.authenticate] },
      (req, rep) => this.updateQuickTags(req, rep)
    );
    app.get('/api/feedback/:id/comments', { preHandler: [app.authenticate] }, (req, rep) => this.listComments(req, rep));
    app.post('/api/feedback/:id/comments', { preHandler: [app.authenticate] }, (req, rep) => this.createComment(req, rep));
    app.get('/api/feedback/:id', { preHandler: [app.authenticate] }, (req, rep) => this.getFeedback(req, rep));
    app.put('/api/feedback/:id', { preHandler: [app.authenticate] }, (req, rep) => this.updateFeedback(req, rep));
    app.post('/api/feedback/:id/vote', { preHandler: [app.authenticate] }, (req, rep) => this.voteFeedback(req, rep));
    app.patch(
      '/api/feedback/:id/status',
      { preHandler: [app.authenticate] },
      (req, rep) => this.updateFeedbackStatus(req, rep)
    );
  }
}

export const feedbackController = new FeedbackController();

export async function feedbackRoutes(app: FastifyInstance) {
  feedbackController.registerRoutes(app);
}
