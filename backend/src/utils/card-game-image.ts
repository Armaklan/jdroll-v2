/**
 * Validation des images des cartes du Jeu de cartes.
 *
 * Trois formes sont acceptées :
 * - une URL HTTP(S) absolue valide ;
 * - un chemin local d'upload `/files/...` sûr ;
 * - le chemin local généré `/api/card-images/<id>` des cartes standard.
 *
 * Les chemins locaux doivent être sans traversée de répertoire (`..` ni
 * antislash). Tout le reste (schémas `javascript:`, `data:`, chemins relatifs
 * hors préfixes sûrs, URL protocol-relatives, chaînes invalides) est refusé.
 */
const SAFE_LOCAL_PREFIXES = ['/files/', '/api/card-images/'];

export function isValidCardImageUrl(url: string): boolean {
  const trimmed = (url ?? '').trim();
  if (!trimmed) {
    return false;
  }

  if (SAFE_LOCAL_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return !trimmed.includes('..') && !trimmed.includes('\\');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:';
}
