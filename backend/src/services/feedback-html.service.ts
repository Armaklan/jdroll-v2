import sanitizeHtml from 'sanitize-html';

const colorPattern = /^(#[0-9a-f]{3,8}|rgba?\([0-9\s.,%]+\)|var\(--[a-z0-9-]+(?:,\s*(?:#[0-9a-f]{3,8}|rgba?\([0-9\s.,%]+\)))?\))$/i;
const sizePattern = /^(?:\d{1,4}(?:px|em|rem|%)|auto)$/i;
const forumMarkupPattern = /\[(?:private|hide|pnj|carte)(?:\]|)/i;

export function containsForumSpecificMarkup(html: string): boolean {
  return forumMarkupPattern.test(html || '');
}

/**
 * Conserve le HTML riche produit par WysiwygEditor tout en supprimant les
 * contenus actifs, les attributs événementiels et les URL dangereuses.
 */
export function sanitizeFeedbackHtml(html: string): string {
  return sanitizeHtml(html || '', {
    allowedTags: [
      'address', 'article', 'aside', 'footer', 'header', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'hgroup', 'main', 'nav', 'section', 'blockquote', 'dd', 'div', 'dl', 'dt', 'figcaption',
      'figure', 'hr', 'li', 'ol', 'p', 'pre', 'ul', 'a', 'abbr', 'b', 'bdi', 'bdo', 'br',
      'cite', 'code', 'data', 'dfn', 'em', 'font', 'i', 'kbd', 'mark', 'q', 'rp', 'rt',
      'ruby', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'u',
      'var', 'wbr', 'caption', 'col', 'colgroup', 'table', 'tbody', 'td', 'tfoot', 'th',
      'thead', 'tr', 'img', 'details', 'summary',
    ],
    allowedAttributes: {
      '*': ['class', 'style', 'title', 'align', 'dir', 'lang'],
      a: ['href', 'name', 'target', 'rel', 'title'],
      img: ['src', 'srcset', 'alt', 'title', 'width', 'height', 'loading'],
      font: ['size', 'color', 'face'],
      ol: ['start', 'reversed', 'type'],
      li: ['value'],
      td: ['colspan', 'rowspan', 'headers', 'scope'],
      th: ['colspan', 'rowspan', 'headers', 'scope'],
      col: ['span', 'width'],
      colgroup: ['span', 'width'],
      details: ['open'],
    },
    allowedStyles: {
      '*': {
        'text-align': [/^(?:left|right|center|justify)$/i],
        'font-size': [sizePattern],
        'font-weight': [/^(?:bold|normal|[1-9]00)$/i],
        'font-style': [/^(?:italic|normal)$/i],
        'text-decoration': [/^[a-z\s]+$/i],
        color: [colorPattern],
        'background-color': [colorPattern],
        width: [sizePattern],
        height: [sizePattern],
        'max-width': [sizePattern],
        'margin-left': [/^\d{1,3}px$/i],
        'vertical-align': [/^(?:top|middle|bottom)$/i],
      },
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
    },
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attribs) => ({
        tagName: 'a',
        attribs: {
          ...attribs,
          rel: 'noopener noreferrer',
        },
      }),
    },
  }).trim();
}

export function hasFeedbackHtmlContent(html: string): boolean {
  const sanitized = sanitizeFeedbackHtml(html);
  const text = sanitized
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .trim();

  return text.length > 0 || /<(?:img|hr|table)(?:\s|>)/i.test(sanitized);
}
