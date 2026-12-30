import type { GrammarMatch } from '../api/grammar';

function isSameMatch(left: GrammarMatch, right: GrammarMatch): boolean {
  return left.ruleId === right.ruleId
    && left.offset === right.offset
    && left.length === right.length;
}

/**
 * Adapte les suggestions encore affichées après l'application d'un remplacement.
 *
 * Les offsets sont relatifs au texte envoyé à LanguageTool. Une correction qui
 * change la longueur du texte décale donc toutes les suggestions situées après
 * celle-ci. Les suggestions qui chevauchent la zone remplacée ne sont plus
 * fiables et sont retirées, tandis que les autres restent disponibles pendant
 * la prochaine vérification.
 */
export function updateGrammarMatchesAfterReplacement(
  matches: GrammarMatch[],
  applied: GrammarMatch,
  replacement: string
): GrammarMatch[] {
  const appliedStart = applied.offset;
  const appliedEnd = appliedStart + applied.length;
  const offsetDelta = replacement.length - applied.length;

  return matches.flatMap((candidate) => {
    if (isSameMatch(candidate, applied)) {
      return [];
    }

    const candidateStart = candidate.offset;
    const candidateEnd = candidateStart + candidate.length;
    const overlaps = candidateStart < appliedEnd && candidateEnd > appliedStart;
    if (overlaps) {
      return [];
    }

    if (candidateStart >= appliedEnd) {
      return [{ ...candidate, offset: candidateStart + offsetDelta }];
    }

    return [candidate];
  });
}
