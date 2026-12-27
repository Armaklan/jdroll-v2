import type {
  CreateFeedbackCommentRepositoryInput,
  CreateFeedbackRepositoryInput,
  IFeedbackRepository,
  UpdateFeedbackRepositoryInput,
  UpdateFeedbackStatusRepositoryInput,
} from '../../src/repositories/feedback.repository.js';
import type { Feedback, FeedbackComment, FeedbackTag } from '../../src/types/index.js';

export function makeFeedback(overrides: Partial<Feedback> = {}): Feedback {
  return {
    id: 1,
    title: 'Feedback de test',
    description: '<p>Description de test</p>',
    status: 'nouveau',
    createdAt: '2026-01-01 10:00:00',
    authorId: 2,
    authorUsername: 'testuser',
    authorAvatar: '',
    authorProfil: 0,
    tags: [{ id: 1, name: 'Bugs', isQuickAccess: true }],
    votesCount: 0,
    hasVoted: false,
    ...overrides,
  };
}

export function makeComment(overrides: Partial<FeedbackComment> = {}): FeedbackComment {
  return {
    id: 1,
    feedbackId: 1,
    content: '<p>Commentaire de test</p>',
    createdAt: '2026-01-01 11:00:00',
    authorId: 2,
    authorUsername: 'testuser',
    authorAvatar: '',
    authorProfil: 0,
    ...overrides,
  };
}

export class InMemoryFeedbackRepository implements IFeedbackRepository {
  feedbacks: Feedback[] = [];
  tags: FeedbackTag[] = [
    { id: 1, name: 'Bugs', isQuickAccess: true },
    { id: 2, name: 'Fonctionnalité', isQuickAccess: true },
    { id: 3, name: 'Petite demande', isQuickAccess: true },
  ];
  votes: Array<{ feedbackId: number; userId: number }> = [];
  comments: FeedbackComment[] = [];
  private nextFeedbackId = 1;
  private nextTagId = 4;
  private nextCommentId = 1;

  async findAll(userId: number): Promise<Feedback[]> {
    return this.feedbacks.map((feedback) => this.withViewer(feedback, userId));
  }

  async findById(id: number, userId: number): Promise<Feedback | null> {
    const feedback = this.feedbacks.find((item) => item.id === id);
    return feedback ? this.withViewer(feedback, userId) : null;
  }

  async create(input: CreateFeedbackRepositoryInput): Promise<Feedback> {
    const id = this.nextFeedbackId++;
    const feedback: Feedback = {
      id,
      title: input.title,
      description: input.description,
      status: 'nouveau',
      createdAt: new Date(2026, 0, 1, 0, 0, id).toISOString(),
      authorId: input.userId,
      authorUsername: `user-${input.userId}`,
      authorAvatar: '',
      authorProfil: 0,
      tags: this.resolveTags(input.tags),
      votesCount: 0,
      hasVoted: false,
    };
    this.feedbacks.push(feedback);
    return this.withViewer(feedback, input.userId);
  }

  async update(input: UpdateFeedbackRepositoryInput): Promise<Feedback | null> {
    const feedback = this.feedbacks.find((item) => item.id === input.id);
    if (!feedback) return null;
    feedback.title = input.title;
    feedback.description = input.description;
    feedback.tags = this.resolveTags(input.tags);
    return this.withViewer(feedback, input.userId);
  }

  async updateStatus(input: UpdateFeedbackStatusRepositoryInput): Promise<Feedback | null> {
    const feedback = this.feedbacks.find((item) => item.id === input.id);
    if (!feedback) return null;
    feedback.status = input.status;
    return this.withViewer(feedback, input.userId);
  }

  async addVote(feedbackId: number, userId: number): Promise<boolean> {
    if (this.votes.some((vote) => vote.feedbackId === feedbackId && vote.userId === userId)) {
      return false;
    }
    this.votes.push({ feedbackId, userId });
    return true;
  }

  async findComments(feedbackId: number): Promise<FeedbackComment[]> {
    return this.comments
      .filter((comment) => comment.feedbackId === feedbackId)
      .map((comment) => ({ ...comment }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  }

  async createComment(input: CreateFeedbackCommentRepositoryInput): Promise<FeedbackComment> {
    const comment: FeedbackComment = {
      id: this.nextCommentId++,
      feedbackId: input.feedbackId,
      content: input.content,
      createdAt: new Date(2026, 0, 2, 0, 0, this.nextCommentId).toISOString(),
      authorId: input.userId,
      authorUsername: `user-${input.userId}`,
      authorAvatar: '',
      authorProfil: 0,
    };
    this.comments.push(comment);
    return { ...comment };
  }

  async listTags(): Promise<FeedbackTag[]> {
    return this.tags
      .map((tag) => ({ ...tag }))
      .sort((a, b) => Number(b.isQuickAccess) - Number(a.isQuickAccess) || a.name.localeCompare(b.name, 'fr'));
  }

  async setQuickAccessTags(tagIds: number[]): Promise<void> {
    const selected = new Set(tagIds);
    this.tags = this.tags.map((tag) => ({ ...tag, isQuickAccess: selected.has(tag.id) }));
  }

  private resolveTags(names: string[]): FeedbackTag[] {
    return names.map((name) => {
      let tag = this.tags.find((item) => item.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'));
      if (!tag) {
        tag = { id: this.nextTagId++, name, isQuickAccess: false };
        this.tags.push(tag);
      }
      return { ...tag };
    });
  }

  private withViewer(feedback: Feedback, userId: number): Feedback {
    return {
      ...feedback,
      tags: feedback.tags.map((tag) => ({
        ...tag,
        isQuickAccess: this.tags.find((item) => item.id === tag.id)?.isQuickAccess ?? tag.isQuickAccess,
      })),
      votesCount: this.votes.filter((vote) => vote.feedbackId === feedback.id).length,
      hasVoted: this.votes.some((vote) => vote.feedbackId === feedback.id && vote.userId === userId),
    };
  }
}
