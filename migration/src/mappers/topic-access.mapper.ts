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
  /** Espaces source, avec leur flag acces_restreint lorsqu'il est disponible. */
  espaces?: SourceEspace[];
  rights: SourceAccessRight[];
  /** Tous les intervenants de la campagne, y compris les CREA et MJ. */
  campaignIntervenantIds: number[];
}

export interface TopicAccessDecision {
  isPrivate: boolean;
  /**
   * Intervenants source avec un droit explicite, dans l'ordre de la campagne
   * et sans doublon.
   */
  allowedIntervenantIds: number[];
}

function rightKey(level: SourceAccessLevel, entityId: number): string {
  return `${level}:${entityId}`;
}

/**
 * Résout les droits d'un topic en remontant son arborescence source.
 * Lorsqu'il est connu, `acces_restreint` de l'espace fixe la visibilité :
 * 0 = public, 1 = privé. Dans un espace privé, le premier niveau qui possède
 * au moins un droit renseigne les lecteurs (thème, groupe, section, espace) ;
 * sans droit, la liste est vide et le MJ propriétaire conserve son accès
 * automatique, sans lecteur associé dans `can_read`. Sans flag d'espace, le
 * comportement historique basé sur les droits est conservé.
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
    : context.espaces?.find((candidate) => candidate.id === espaceId);
  const isRestrictedEspace = espace?.accesRestreint === true;

  // Un espace explicitement public le reste, même si des droits partiels
  // existent sur sa branche.
  if (espace?.accesRestreint === false) {
    return {
      isPrivate: false,
      allowedIntervenantIds: campaignIntervenantIds,
    };
  }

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
      isPrivate: isRestrictedEspace ||
        allowedIntervenantIds.length !== campaignIntervenantIds.length,
      allowedIntervenantIds,
    };
  }

  if (isRestrictedEspace) {
    // Le MJ propriétaire a accès automatiquement : ne pas créer de lecteur
    // associé lorsqu'aucun destinataire n'est défini dans la branche.
    return {
      isPrivate: true,
      allowedIntervenantIds: [],
    };
  }

  return {
    isPrivate: false,
    allowedIntervenantIds: campaignIntervenantIds,
  };
}
