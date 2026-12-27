import { feedbackRepository, IFeedbackRepository } from '../../repositories/feedback.repository.js';
import { Feedback } from '../../types/index.js';
import { normalizeFeedbackInput } from './feedback-input.js';

export interface CreateFeedbackInput {
  userId: number;
  title: string;
  description: string;
  tags: string[];
}

export class CreateFeedbackUseCase {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async execute(input: CreateFeedbackInput): Promise<Feedback> {
    const normalized = normalizeFeedbackInput(input.title, input.description, input.tags);
    return this.feedbackRepo.create({
      userId: input.userId,
      ...normalized,
    });
  }
}

export const createFeedbackUseCase = new CreateFeedbackUseCase();
