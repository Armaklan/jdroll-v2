import { feedbackRepository, IFeedbackRepository } from '../../repositories/feedback.repository.js';
import { FeedbackNotFoundError, ValidationError } from '../../errors/domain.errors.js';
import { FeedbackComment } from '../../types/index.js';
import {
  containsForumSpecificMarkup,
  hasFeedbackHtmlContent,
  sanitizeFeedbackHtml,
} from '../../services/feedback-html.service.js';

export interface CreateFeedbackCommentInput {
  feedbackId: number;
  userId: number;
  content: string;
}

export class CreateFeedbackCommentUseCase {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async execute(input: CreateFeedbackCommentInput): Promise<FeedbackComment> {
    const feedback = await this.feedbackRepo.findById(input.feedbackId, input.userId);
    if (!feedback) {
      throw new FeedbackNotFoundError(`Feedback ${input.feedbackId} introuvable`);
    }

    if (!input.content || input.content.length > 10000) {
      throw new ValidationError('Le commentaire est obligatoire et limité à 10000 caractères');
    }
    if (containsForumSpecificMarkup(input.content)) {
      throw new ValidationError('Les balises Privé, Masqué, PNJ et Carte sont réservées au forum');
    }
    const content = sanitizeFeedbackHtml(input.content);
    if (!hasFeedbackHtmlContent(content)) {
      throw new ValidationError('Le commentaire ne peut pas être vide');
    }

    return this.feedbackRepo.createComment({
      feedbackId: input.feedbackId,
      userId: input.userId,
      content,
    });
  }
}

export const createFeedbackCommentUseCase = new CreateFeedbackCommentUseCase();
