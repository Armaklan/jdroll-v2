import { feedbackRepository, IFeedbackRepository } from '../../repositories/feedback.repository.js';
import { FeedbackNotFoundError, ForbiddenError } from '../../errors/domain.errors.js';
import { Feedback } from '../../types/index.js';
import { ADMIN_PROFILE } from '../user/assign-user-title.usecase.js';
import { normalizeFeedbackInput } from './feedback-input.js';

export interface UpdateFeedbackInput {
  id: number;
  requesterId: number;
  requesterProfil: number;
  title: string;
  description: string;
  tags: string[];
}

export class UpdateFeedbackUseCase {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async execute(input: UpdateFeedbackInput): Promise<Feedback> {
    if (input.requesterProfil !== ADMIN_PROFILE) {
      throw new ForbiddenError('Seul un administrateur peut modifier un feedback');
    }

    const normalized = normalizeFeedbackInput(input.title, input.description, input.tags);
    const updated = await this.feedbackRepo.update({
      id: input.id,
      userId: input.requesterId,
      ...normalized,
    });
    if (!updated) {
      throw new FeedbackNotFoundError(`Feedback ${input.id} introuvable`);
    }
    return updated;
  }
}

export const updateFeedbackUseCase = new UpdateFeedbackUseCase();
