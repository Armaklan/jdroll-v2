import DOMPurify from 'dompurify';
import { FeedbackStatus } from '../types/feedback';

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  nouveau: 'Nouveau',
  planifie: 'Planifié',
  rejete: 'Rejeté',
  cloture: 'Clôturé',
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
    case 'cloture':
      return 'bg-slate-200 text-slate-800 border-slate-400';
    default:
      return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  }
}

export function getFeedbackStatusBorderClass(status: FeedbackStatus): string {
  switch (status) {
    case 'planifie':
      return 'border-l-green-500';
    case 'rejete':
      return 'border-l-red-500';
    case 'cloture':
      return 'border-l-black';
    default:
      return 'border-l-slate-300';
  }
}

function normalizeTagName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

export function getFeedbackTagClass(name: string, selected = false, defaultClass = ''): string {
  const normalized = normalizeTagName(name);
  if (normalized === 'bugs') {
    return selected
      ? 'bg-red-600 text-white border-red-600 hover:bg-red-700 hover:border-red-700'
      : 'bg-red-100 text-red-700 border-red-200 hover:bg-red-200 hover:border-red-300 hover:text-red-800';
  }
  if (normalized === 'fonctionnalite' || normalized === 'fonctionnalites') {
    return selected
      ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700 hover:border-blue-700'
      : 'bg-blue-100 text-blue-700 border-blue-200 hover:bg-blue-200 hover:border-blue-300 hover:text-blue-800';
  }
  return selected
    ? 'bg-indigo-600 text-white border-indigo-600'
    : defaultClass;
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
