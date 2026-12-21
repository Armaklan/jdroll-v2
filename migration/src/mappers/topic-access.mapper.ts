import type {
  SourceAccessLevel,
  SourceAccessRight,
  SourceGroupe,
  SourceSection,
  SourceTheme,
} from '../types.js';

export interface TopicAccessContext {
  themes: SourceTheme[];
  groupes: SourceGroupe[];
  sections: SourceSection[];
  rights: SourceAccessRight[];
  /** Tous les intervenants de la campagne, y compris les CREA et MJ. */
  campaignIntervenantIds: number[];
}

export interface TopicAccessDecision {
  isPrivate: boolean;
  /** Intervenants source autorisés, dans l'ordre de la campagne et sans doublon. */
  allowedIntervenantIds: number[];
}

function rightKey(level: SourceAccessLevel, entityId: number): string {
  return `${level}:${entityId}`;
}

/**
 * Résout les droits d'un topic en remontant son arborescence source.
 * Le premier niveau qui possède au moins un droit est celui qui s'applique :
 * thème, puis groupe, puis section, puis espace. Sans aucun droit, tout le
 * monde dans la campagne est autorisé et le topic reste public.
 */
export function resolveTopicAccess(
  themeId: number,
  context: TopicAccessContext
): TopicAccessDecision {
  const campaignIntervenantIds = [...new Set(context.campaignIntervenantIds)];
  const theme = context.themes.find((candidate) => candidate.id === themeId);
  const groupe = theme
    ? context.groupes.find((candidate) => candidate.id === theme.groupeId)
    : undefined;
  const section = groupe?.sectionId !== null && groupe?.sectionId !== undefined
    ? context.sections.find((candidate) => candidate.id === groupe.sectionId)
    : undefined;
  const espaceId = groupe?.espaceId ?? section?.espaceId ?? null;

  const rightsByEntity = new Map<string, Set<number>>();
  for (const right of context.rights) {
    const key = rightKey(right.level, right.entityId);
    const allowed = rightsByEntity.get(key) ?? new Set<number>();
    allowed.add(right.intervenantId);
    rightsByEntity.set(key, allowed);
  }

  const candidates: [SourceAccessLevel, number | null | undefined][] = [
    ['theme', theme?.id],
    ['groupe', groupe?.id],
    ['section', section?.id],
    ['espace', espaceId],
  ];

  for (const [level, entityId] of candidates) {
    if (entityId === null || entityId === undefined) {
      continue;
    }
    const allowed = rightsByEntity.get(rightKey(level, entityId));
    if (!allowed) {
      continue;
    }

    const allowedIntervenantIds = campaignIntervenantIds.filter((id) => allowed.has(id));
    return {
      isPrivate: allowedIntervenantIds.length !== campaignIntervenantIds.length,
      allowedIntervenantIds,
    };
  }

  return {
    isPrivate: false,
    allowedIntervenantIds: campaignIntervenantIds,
  };
}
