import { ValidationError } from '../../errors/domain.errors.js';
import {
  containsForumSpecificMarkup,
  hasFeedbackHtmlContent,
  sanitizeFeedbackHtml,
} from '../../services/feedback-html.service.js';

export interface NormalizedFeedbackInput {
  title: string;
  description: string;
  tags: string[];
}

export function normalizeFeedbackInput(
  rawTitle: string,
  rawDescription: string,
  rawTags: string[]
): NormalizedFeedbackInput {
  const title = (rawTitle || '').trim();
  if (!title) {
    throw new ValidationError('Le titre du feedback est obligatoire');
  }
  if (title.length > 500) {
    throw new ValidationError('Le titre du feedback ne peut pas dépasser 500 caractères');
  }

  if (!rawDescription || rawDescription.length > 100000) {
    throw new ValidationError('La description du feedback est obligatoire et limitée à 100000 caractères');
  }
  if (containsForumSpecificMarkup(rawDescription)) {
    throw new ValidationError('Les balises Privé, Masqué, PNJ et Carte sont réservées au forum');
  }
  const description = sanitizeFeedbackHtml(rawDescription);
  if (!hasFeedbackHtmlContent(description)) {
    throw new ValidationError('La description du feedback est obligatoire');
  }

  if (!Array.isArray(rawTags)) {
    throw new ValidationError('Au moins un tag est obligatoire');
  }
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const rawTag of rawTags) {
    const name = (rawTag || '').trim().replace(/\s+/g, ' ');
    if (!name) {
      throw new ValidationError('Les tags ne peuvent pas être vides');
    }
    if (name.length > 50) {
      throw new ValidationError('Un tag ne peut pas dépasser 50 caractères');
    }
    const key = name.toLocaleLowerCase('fr');
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(name);
  }
  if (tags.length === 0) {
    throw new ValidationError('Au moins un tag est obligatoire');
  }
  if (tags.length > 10) {
    throw new ValidationError('Un feedback ne peut pas avoir plus de 10 tags');
  }

  return { title, description, tags };
}
