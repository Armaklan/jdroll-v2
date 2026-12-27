import { feedbackRepository, IFeedbackRepository } from '../../repositories/feedback.repository.js';
import { FeedbackNotFoundError, ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
import { FEEDBACK_STATUSES, Feedback, FeedbackStatus } from '../../types/index.js';
import { ADMIN_PROFILE } from '../user/assign-user-title.usecase.js';

export interface UpdateFeedbackStatusInput {
  id: number;
  requesterId: number;
  requesterProfil: number;
  status: FeedbackStatus;
}

export class UpdateFeedbackStatusUseCase {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async execute(input: UpdateFeedbackStatusInput): Promise<Feedback> {
    if (input.requesterProfil !== ADMIN_PROFILE) {
      throw new ForbiddenError('Seul un administrateur peut modifier le statut d’un feedback');
    }
    if (!FEEDBACK_STATUSES.includes(input.status)) {
      throw new ValidationError('Statut de feedback invalide');
    }

    const updated = await this.feedbackRepo.updateStatus({
      id: input.id,
      userId: input.requesterId,
      status: input.status,
    });
    if (!updated) {
      throw new FeedbackNotFoundError(`Feedback ${input.id} introuvable`);
    }
    return updated;
  }
}

export const updateFeedbackStatusUseCase = new UpdateFeedbackStatusUseCase();
