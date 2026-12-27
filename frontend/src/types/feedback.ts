export type FeedbackStatus = 'nouveau' | 'planifie' | 'rejete';
export type FeedbackSort = 'recent' | 'votes';

export interface FeedbackTag {
  id: number;
  name: string;
  isQuickAccess: boolean;
}

export interface Feedback {
  id: number;
  title: string;
  description: string;
  status: FeedbackStatus;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorAvatar: string;
  authorProfil: number;
  tags: FeedbackTag[];
  votesCount: number;
  hasVoted: boolean;
}

export interface FeedbackComment {
  id: number;
  feedbackId: number;
  content: string;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorAvatar: string;
  authorProfil: number;
}

export interface FeedbackListFilters {
  search?: string;
  tagIds?: number[];
  sort?: FeedbackSort;
}

export interface FeedbackInput {
  title: string;
  description: string;
  tags: string[];
}
