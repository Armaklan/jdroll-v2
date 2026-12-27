import { feedbackRepository, IFeedbackRepository } from '../../repositories/feedback.repository.js';
import { FeedbackAlreadyVotedError, FeedbackNotFoundError } from '../../errors/domain.errors.js';
import { Feedback } from '../../types/index.js';

export interface VoteFeedbackInput {
  feedbackId: number;
  userId: number;
}

export class VoteFeedbackUseCase {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async execute(input: VoteFeedbackInput): Promise<Feedback> {
    const existing = await this.feedbackRepo.findById(input.feedbackId, input.userId);
    if (!existing) {
      throw new FeedbackNotFoundError(`Feedback ${input.feedbackId} introuvable`);
    }
    if (existing.hasVoted) {
      throw new FeedbackAlreadyVotedError();
    }

    const inserted = await this.feedbackRepo.addVote(input.feedbackId, input.userId);
    if (!inserted) {
      // La contrainte unique SQL reste le garant final en cas de votes concurrents.
      throw new FeedbackAlreadyVotedError();
    }

    const updated = await this.feedbackRepo.findById(input.feedbackId, input.userId);
    if (!updated) {
      throw new FeedbackNotFoundError(`Feedback ${input.feedbackId} introuvable`);
    }
    return updated;
  }
}

export const voteFeedbackUseCase = new VoteFeedbackUseCase();
