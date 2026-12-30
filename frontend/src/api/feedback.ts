import {
  Feedback,
  FeedbackComment,
  FeedbackInput,
  FeedbackListFilters,
  FeedbackStatus,
  FeedbackTag,
} from '../types/feedback';
import { getToken } from './auth';

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(endpoint, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || `Erreur requête (${response.status})`);
  }
  return data as T;
}

export const feedbackApi = {
  async getFeedbacks(filters: FeedbackListFilters = {}): Promise<{ feedbacks: Feedback[] }> {
    const params = new URLSearchParams();
    if (filters.search) params.set('search', filters.search);
    if (filters.tagIds && filters.tagIds.length > 0) params.set('tags', filters.tagIds.join(','));
    if (filters.includeClosed) params.set('includeClosed', 'true');
    params.set('sort', filters.sort || 'recent');
    params.set('_', Date.now().toString());
    return request<{ feedbacks: Feedback[] }>(`/api/feedback?${params.toString()}`);
  },

  async getFeedback(id: number): Promise<{ feedback: Feedback }> {
    return request<{ feedback: Feedback }>(`/api/feedback/${id}?_=${Date.now()}`);
  },

  async getComments(id: number): Promise<{ comments: FeedbackComment[] }> {
    return request<{ comments: FeedbackComment[] }>(`/api/feedback/${id}/comments?_=${Date.now()}`);
  },

  async createComment(id: number, content: string): Promise<{ comment: FeedbackComment }> {
    return request<{ comment: FeedbackComment }>(`/api/feedback/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },

  async createFeedback(input: FeedbackInput): Promise<{ feedback: Feedback }> {
    return request<{ feedback: Feedback }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateFeedback(id: number, input: FeedbackInput): Promise<{ feedback: Feedback }> {
    return request<{ feedback: Feedback }>(`/api/feedback/${id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async updateFeedbackStatus(id: number, status: FeedbackStatus): Promise<{ feedback: Feedback }> {
    return request<{ feedback: Feedback }>(`/api/feedback/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async voteFeedback(id: number): Promise<{ feedback: Feedback }> {
    return request<{ feedback: Feedback }>(`/api/feedback/${id}/vote`, { method: 'POST' });
  },

  async getTags(): Promise<{ tags: FeedbackTag[] }> {
    return request<{ tags: FeedbackTag[] }>(`/api/feedback/tags?_=${Date.now()}`);
  },

  async updateQuickTags(tagIds: number[]): Promise<{ tags: FeedbackTag[] }> {
    return request<{ tags: FeedbackTag[] }>('/api/feedback/tags/quick-access', {
      method: 'PUT',
      body: JSON.stringify({ tagIds }),
    });
  },
};
