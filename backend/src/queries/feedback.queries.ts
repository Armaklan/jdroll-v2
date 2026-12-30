import { decode } from 'he';
import { feedbackRepository, IFeedbackRepository } from '../repositories/feedback.repository.js';
import { Feedback, FeedbackComment, FeedbackListFilters, FeedbackTag } from '../types/index.js';
import { FeedbackNotFoundError } from '../errors/domain.errors.js';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

function timestamp(value: string): number {
  const parsed = Date.parse(value.includes('T') ? value : value.replace(' ', 'T'));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function compareRecent(a: Feedback, b: Feedback): number {
  return timestamp(b.createdAt) - timestamp(a.createdAt) || b.id - a.id;
}

export class FeedbackQueries {
  constructor(private readonly feedbackRepo: IFeedbackRepository = feedbackRepository) {}

  async listFeedbacks(userId: number, filters: FeedbackListFilters = {}): Promise<Feedback[]> {
    const feedbacks = await this.feedbackRepo.findAll(userId);
    const keywords = normalizeSearch(filters.search || '').split(/\s+/).filter(Boolean);
    const tagIds = new Set(filters.tagIds || []);

    const filtered = feedbacks.filter((feedback) => {
      if (feedback.status === 'cloture' && !filters.includeClosed) {
        return false;
      }
      if (tagIds.size > 0 && !feedback.tags.some((tag) => tagIds.has(tag.id))) {
        return false;
      }
      if (keywords.length === 0) return true;

      const searchable = normalizeSearch([
        feedback.title,
        decode(feedback.description.replace(/<[^>]*>/g, ' ')),
        ...feedback.tags.map((tag) => tag.name),
      ].join(' '));
      return keywords.every((keyword) => searchable.includes(keyword));
    });

    return filtered.sort((a, b) => {
      if (filters.sort === 'votes') {
        return b.votesCount - a.votesCount || compareRecent(a, b);
      }
      return compareRecent(a, b);
    });
  }

  async getFeedback(id: number, userId: number): Promise<Feedback> {
    const feedback = await this.feedbackRepo.findById(id, userId);
    if (!feedback) {
      throw new FeedbackNotFoundError(`Feedback ${id} introuvable`);
    }
    return feedback;
  }

  async getComments(feedbackId: number, userId: number): Promise<FeedbackComment[]> {
    await this.getFeedback(feedbackId, userId);
    return this.feedbackRepo.findComments(feedbackId);
  }

  async listTags(): Promise<FeedbackTag[]> {
    return this.feedbackRepo.listTags();
  }
}

export const feedbackQueries = new FeedbackQueries();
