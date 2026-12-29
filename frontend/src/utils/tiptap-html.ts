import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'a', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike',
  'span', 'font', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'ul', 'ol', 'li', 'img', 'hr', 'code', 'pre', 'table', 'thead',
  'tbody', 'tfoot', 'tr', 'th', 'td', 'div', 'sup', 'sub',
];

const ALLOWED_ATTR = [
  'href', 'src', 'alt', 'title', 'class', 'style', 'width', 'height',
  'size', 'align', 'colspan', 'rowspan', 'start', 'type', 'target', 'rel',
];

/** Assainit le HTML canonique échangé avec l'API et réouvert par les éditeurs. */
export function sanitizeCanonicalHtml(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
  }) as string;
}

function hasClass(element: HTMLElement, className: string): boolean {
  return (element.getAttribute('class') ?? '').split(/\s+/).includes(className);
}

function replaceWithBbcode(
  element: HTMLElement,
  openingTag: string,
  closingTag: string,
  contentSelector?: string
): void {
  const contentRoot = contentSelector
    ? element.querySelector<HTMLElement>(contentSelector) ?? element
    : element;
  const ownerDocument = element.ownerDocument;
  const fragment = ownerDocument.createDocumentFragment();
  fragment.appendChild(ownerDocument.createTextNode(openingTag));
  // Déplacer les nœuds conserve leur HTML (strong, spans RP, images…).
  Array.from(contentRoot.childNodes).forEach((child) => fragment.appendChild(child));
  fragment.appendChild(ownerDocument.createTextNode(closingTag));
  element.replaceWith(fragment);
}

/**
 * Convertit les nœuds propres à Tiptap en HTML canonique jdRoll. Les balises
 * métier restent du BBCode dans ce HTML, comme dans le WYSIWYG historique ;
 * tous les styles Markdown sont déjà de vrais éléments HTML.
 */
export function tiptapHtmlToStorageHtml(html: string): string {
  if (!html) return '';
  const parsed = new DOMParser().parseFromString(
    `<!doctype html><html><body><div id="jdroll-tiptap-root">${html}</div></body></html>`,
    'text/html'
  );
  const root = parsed.getElementById('jdroll-tiptap-root');
  if (!root) return sanitizeCanonicalHtml(html);

  const visit = (element: HTMLElement) => {
    // Post-ordre : les BBCode imbriqués sont restaurés avant leur parent.
    Array.from(element.children).forEach((child) => visit(child as HTMLElement));
    if (element === root) return;

    if (element.tagName === 'DIV' && hasClass(element, 'private-box') && element.hasAttribute('data-target')) {
      replaceWithBbcode(
        element,
        `[private=${element.getAttribute('data-target') ?? ''}]`,
        '[/private]',
        '.private-content'
      );
      return;
    }
    if (['DIV', 'DETAILS'].includes(element.tagName) && hasClass(element, 'hide-box')) {
      const title = element.getAttribute('data-title')?.trim() ?? '';
      replaceWithBbcode(
        element,
        title ? `[hide=${title}]` : '[hide]',
        '[/hide]',
        '.hide-content'
      );
      return;
    }
    if (element.hasAttribute('data-pnj')) {
      replaceWithBbcode(element, `[pnj=${element.getAttribute('data-pnj') ?? ''}]`, '[/pnj]');
      return;
    }
    if (element.hasAttribute('data-carte')) {
      replaceWithBbcode(element, `[carte=${element.getAttribute('data-carte') ?? ''}]`, '[/carte]');
    }
  };

  visit(root);
  return sanitizeCanonicalHtml(root.innerHTML);
}
