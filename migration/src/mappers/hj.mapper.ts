import { SourceHjPost } from '../types.js';
import { decodeHtmlEntities } from './espritjdr.mapper.js';

/**
 * Préfixe le contenu du post initial d'un HJ avec le nom de l'intervenant,
 * sur le même modèle que les réponses : `<strong>Nom :</strong>` injecté dans
 * le premier bloc de contenu.
 */
function prefixFirstPostAuthor(content: string, authorName: string): string {
  const prefix = `<strong>${authorName} :</strong> `;
  // Si le contenu commence par un paragraphe, on injecte le préfixe dedans
  // pour éviter des balises <p> imbriquées invalides.
  if (content.startsWith('<p>')) {
    return content.replace(/^<p>/, `<p>${prefix}`);
  }
  // Sinon on enveloppe le contenu dans un paragraphe avec le préfixe.
  return `<p>${prefix}${content}</p>`;
}

/**
 * Construit le bloc BBCode jdroll d'un HJ espritjdr (hj_post) : le contenu du
 * HJ et ses réponses (hj_post_reponse), attribuées à leur auteur, enveloppés
 * dans une balise [private=...] ciblant les destinataires fournis.
 *
 * @param hjPost  Le HJ source avec son contenu et ses réponses.
 * @param targets Noms des destinataires (déjà décodés) pour la balise [private=...].
 *                Séparés par des virgules dans le BBCode généré.
 */
export function buildHjPrivateBlock(hjPost: SourceHjPost, targets: string[]): string {
  const authorName = decodeHtmlEntities(hjPost.intervenantFromNom || '');
  const targetList = targets.join(',');
  const lines = [
    `[private=${targetList}]`,
    prefixFirstPostAuthor(hjPost.contenu, authorName),
    ...hjPost.reponses.map(
      (reponse) => `<p><strong>${decodeHtmlEntities(reponse.intervenantNom || '')} :</strong> ${reponse.contenu}</p>`
    ),
    '[/private]',
  ];
  return lines.join('\n');
}
