import DOMPurify from 'dompurify';
import { FeedbackStatus } from '../types/feedback';

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  nouveau: 'Nouveau',
  planifie: 'Planifié',
  rejete: 'Rejeté',
};

export const FEEDBACK_STATUS_OPTIONS = (Object.keys(FEEDBACK_STATUS_LABELS) as FeedbackStatus[]).map((value) => ({
  value,
  label: FEEDBACK_STATUS_LABELS[value],
}));

export function getFeedbackStatusClass(status: FeedbackStatus): string {
  switch (status) {
    case 'planifie':
      return 'bg-blue-100 text-blue-700 border-blue-200';
    case 'rejete':
      return 'bg-red-100 text-red-700 border-red-200';
    default:
      return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  }
}

/** Défense en profondeur avant toute injection du HTML dans le DOM React. */
export function sanitizeFeedbackHtml(html: string): string {
  return DOMPurify.sanitize(html || '', {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['srcdoc'],
  });
}

export function getFeedbackExcerpt(html: string, maxLength = 240): string {
  const sanitized = sanitizeFeedbackHtml(html);
  const document = new DOMParser().parseFromString(sanitized, 'text/html');
  const text = (document.body.textContent || '').replace(/\s+/g, ' ').trim();
  if (text.length <= maxLength) return text;

  const slice = text.slice(0, maxLength);
  const wordBoundary = slice.replace(/\s+\S*$/, '');
  return `${wordBoundary || slice}…`;
}

export function normalizeFeedbackTagName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}
