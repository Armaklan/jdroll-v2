import { feedbackRepository, IFeedbackRepository } from '../../repositories/feedback.repository.js';
import { ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
import { FeedbackTag } from '../../types/index.js';
import { ADMIN_PROFILE } from '../user/assign-user-title.usecase.js';

export interface UpdateQuickFeedbackTagsInput {
  requesterProfil: number;
  tagIds: number[];
}

export class UpdateQuickFeedbackTagsUseCase {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async execute(input: UpdateQuickFeedbackTagsInput): Promise<FeedbackTag[]> {
    if (input.requesterProfil !== ADMIN_PROFILE) {
      throw new ForbiddenError('Seul un administrateur peut gérer les tags en accès rapide');
    }

    const tagIds = [...new Set(input.tagIds)];
    if (tagIds.some((id) => !Number.isInteger(id) || id <= 0) || tagIds.length > 100) {
      throw new ValidationError('Liste de tags en accès rapide invalide');
    }

    const tags = await this.feedbackRepo.listTags();
    const knownIds = new Set(tags.map((tag) => tag.id));
    if (tagIds.some((id) => !knownIds.has(id))) {
      throw new ValidationError('Un des tags sélectionnés n’existe pas');
    }

    await this.feedbackRepo.setQuickAccessTags(tagIds);
    return this.feedbackRepo.listTags();
  }
}

export const updateQuickFeedbackTagsUseCase = new UpdateQuickFeedbackTagsUseCase();
