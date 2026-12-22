import type {
  SourceAccessLevel,
  SourceAccessRight,
  SourceEspace,
  SourceGroupe,
  SourceSection,
  SourceTheme,
} from '../types.js';

export interface TopicAccessContext {
  themes: SourceTheme[];
  groupes: SourceGroupe[];
  sections: SourceSection[];
  espaces: SourceEspace[];
  rights: SourceAccessRight[];
  /** Tous les intervenants de la campagne, y compris les CREA et MJ. */
  campaignIntervenantIds: number[];
  /** Intervenants source ayant le rôle MJ (CREA et MJ assistants). */
  mjIntervenantIds: number[];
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
 * Le premier niveau enfant qui possède au moins un droit est celui qui
 * s'applique : thème, puis groupe, puis section, sans intersection avec les
 * droits des parents. Un espace restreint via `acces_restreint` reste privé,
 * mais ses descendants peuvent étendre les utilisateurs autorisés. Ses propres
 * droits sont le dernier recours ; sans droit dans la branche, seuls les MJ
 * sont autorisés. Les droits propres à un espace public sont ignorés.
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
  const espace = espaceId === null || espaceId === undefined
    ? undefined
    : (context.espaces ?? []).find((candidate) => candidate.id === espaceId);

  const rightsByEntity = new Map<string, Set<number>>();
  for (const right of context.rights) {
    const key = rightKey(right.level, right.entityId);
    const allowed = rightsByEntity.get(key) ?? new Set<number>();
    allowed.add(right.intervenantId);
    rightsByEntity.set(key, allowed);
  }

  const espaceRights = espaceId === null || espaceId === undefined
    ? undefined
    : rightsByEntity.get(rightKey('espace', espaceId));
  const isRestrictedEspace = Boolean(espace?.accesRestreint);
  const mjIntervenantIds = new Set(context.mjIntervenantIds ?? []);
  const restrictedEspaceAllowedIds = espace && isRestrictedEspace
    ? campaignIntervenantIds.filter((id) =>
        espaceRights ? espaceRights.has(id) : mjIntervenantIds.has(id)
      )
    : null;

  const candidates: [SourceAccessLevel, number | null | undefined][] = [
    ['theme', theme?.id],
    ['groupe', groupe?.id],
    ['section', section?.id],
  ];
  // Les droits propres à un espace public sont ignorés : acces_restreint = 0
  // signifie public. Pour un espace privé, ils sont le droit le plus éloigné.
  if (!espace || isRestrictedEspace) {
    candidates.push(['espace', espaceId]);
  }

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
      isPrivate: restrictedEspaceAllowedIds !== null ||
        allowedIntervenantIds.length !== campaignIntervenantIds.length,
      allowedIntervenantIds,
    };
  }

  if (restrictedEspaceAllowedIds !== null) {
    return {
      isPrivate: true,
      allowedIntervenantIds: restrictedEspaceAllowedIds,
    };
  }

  return {
    isPrivate: false,
    allowedIntervenantIds: campaignIntervenantIds,
  };
}
