import { parseCardId } from './card-catalog.js';

/**
 * Rendu SVG local des cartes standard du Jeu de cartes (enseignes, couleurs,
 * rangs, jokers, cavaliers, atouts 1..21 et Excuse). Toutes les valeurs
 * dynamiques interpolées dans le XML sont échappées via escapeXml.
 */

/** Échappe les caractères dangereux pour du XML (texte et attributs). */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const FONT = 'font-family="Georgia, serif"';

function frame(stroke: string): string {
  return `<rect x="1.5" y="1.5" width="117" height="165" rx="10" fill="#ffffff" stroke="${stroke}" stroke-width="3"/>`;
}

/**
 * Génère le SVG d'une carte standard, ou null si l'identifiant est inconnu.
 */
export function renderCardSvg(cardId: string): string | null {
  const card = parseCardId(cardId);
  if (!card) {
    return null;
  }

  const common =
    `xmlns="http://www.w3.org/2000/svg" width="120" height="168" viewBox="0 0 120 168" ` +
    `role="img" aria-label="${escapeXml(card.label)}" data-card-id="${escapeXml(card.id)}"`;

  let body: string;
  switch (card.kind) {
    case 'suit': {
      const color = card.color;
      const rank = escapeXml(card.rankShort ?? '');
      const symbol = escapeXml(card.suitSymbol ?? '');
      body = `
  ${frame(color)}
  <text x="12" y="30" ${FONT} font-size="22" font-weight="bold" fill="${color}">${rank}</text>
  <text x="12" y="52" ${FONT} font-size="22" fill="${color}">${symbol}</text>
  <text x="60" y="94" ${FONT} font-size="46" font-weight="bold" text-anchor="middle" fill="${color}">${rank}</text>
  <text x="60" y="132" ${FONT} font-size="36" text-anchor="middle" fill="${color}">${symbol}</text>
  <g transform="rotate(180 60 84)">
    <text x="12" y="30" ${FONT} font-size="22" font-weight="bold" fill="${color}">${rank}</text>
    <text x="12" y="52" ${FONT} font-size="22" fill="${color}">${symbol}</text>
  </g>`;
      break;
    }
    case 'joker': {
      const color = card.color;
      body = `
  ${frame(color)}
  <text x="60" y="72" ${FONT} font-size="26" font-weight="bold" text-anchor="middle" fill="${color}">JOKER</text>
  <text x="60" y="118" ${FONT} font-size="42" text-anchor="middle" fill="${color}">★</text>`;
      break;
    }
    case 'atout': {
      const color = card.color;
      body = `
  ${frame(color)}
  <text x="60" y="42" ${FONT} font-size="17" font-weight="bold" text-anchor="middle" fill="${color}">ATOUT</text>
  <text x="60" y="100" ${FONT} font-size="48" font-weight="bold" text-anchor="middle" fill="${color}">${card.atoutNumber}</text>
  <text x="60" y="136" ${FONT} font-size="30" text-anchor="middle" fill="${color}">★</text>`;
      break;
    }
    case 'excuse': {
      const color = card.color;
      body = `
  ${frame(color)}
  <text x="60" y="82" ${FONT} font-size="24" font-weight="bold" text-anchor="middle" fill="${color}">EXCUSE</text>
  <text x="60" y="124" ${FONT} font-size="38" text-anchor="middle" fill="${color}">★</text>`;
      break;
    }
  }

  return `<svg ${common}>${body}\n</svg>`;
}
