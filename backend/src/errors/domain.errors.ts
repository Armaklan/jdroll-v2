export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class UserAlreadyExistsError extends DomainError {
  constructor(message = 'Cet identifiant ou email est déjà utilisé') {
    super(message);
  }
}

export class InvalidCredentialsError extends DomainError {
  constructor(message = 'Identifiant ou mot de passe incorrect') {
    super(message);
  }
}

export class UserNotFoundError extends DomainError {
  constructor(message = 'Utilisateur introuvable') {
    super(message);
  }
}

export class CampaignNotFoundError extends DomainError {
  constructor(message = 'Campagne introuvable') {
    super(message);
  }
}

export class TopicNotFoundError extends DomainError {
  constructor(message = 'Sujet introuvable') {
    super(message);
  }
}

export class CharacterNotFoundError extends DomainError {
  constructor(message = 'Personnage introuvable') {
    super(message);
  }
}

export class SectionNotFoundError extends DomainError {
  constructor(message = 'Section introuvable') {
    super(message);
  }
}

export class CategoryNotFoundError extends DomainError {
  constructor(message = 'Catégorie introuvable') {
    super(message);
  }
}

export class MessageNotFoundError extends DomainError {
  constructor(message = 'Message introuvable') {
    super(message);
  }
}

export class PostNotFoundError extends DomainError {
  constructor(message = 'Message introuvable') {
    super(message);
  }
}

export class NoteNotFoundError extends DomainError {
  constructor(message = 'Note introuvable') {
    super(message);
  }
}

export class CarteNotFoundError extends DomainError {
  constructor(message = 'Carte introuvable') {
    super(message);
  }
}

export class AnnonceNotFoundError extends DomainError {
  constructor(message = 'Annonce introuvable') {
    super(message);
  }
}

export class FeedbackNotFoundError extends DomainError {
  constructor(message = 'Feedback introuvable') {
    super(message);
  }
}

export class FeedbackAlreadyVotedError extends DomainError {
  constructor(message = 'Vous avez déjà voté pour ce feedback') {
    super(message);
  }
}

export class AbsenceNotFoundError extends DomainError {
  constructor(message = 'Absence introuvable') {
    super(message);
  }
}

export class FeatureNotFoundError extends DomainError {
  constructor(message = 'Feature introuvable') {
    super(message);
  }
}

export class ThemeNotFoundError extends DomainError {
  constructor(message = 'Thème introuvable') {
    super(message);
  }
}

export class TopicClosedError extends DomainError {
  constructor(message = 'Ce sujet est fermé') {
    super(message);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'Action non autorisée') {
    super(message);
  }
}

export class ValidationError extends DomainError {
  public details?: unknown;

  constructor(message = 'Données invalides', details?: unknown) {
    super(message);
    this.details = details;
  }
}

export class AntibotError extends DomainError {
  constructor(message = 'Inscription impossible pour le moment, veuillez réessayer') {
    super(message);
  }
}

export class InvalidPasswordResetTokenError extends DomainError {
  constructor(message = 'Lien de réinitialisation invalide') {
    super(message);
  }
}

export class ExpiredPasswordResetTokenError extends DomainError {
  constructor(message = 'Ce lien de réinitialisation a expiré (validité de 30 minutes)') {
    super(message);
  }
}

export class CardGameNotFoundError extends DomainError {
  constructor(message = "Aucun jeu de cartes n'est configuré pour cette campagne") {
    super(message);
  }
}

export class EmptyDeckError extends DomainError {
  constructor(message = 'La pioche est vide : demandez au MJ de mélanger la défausse') {
    super(message);
  }
}

export class CardNotInHandError extends DomainError {
  constructor(message = 'Cette carte ne se trouve pas dans la main concernée') {
    super(message);
  }
}

export class CardGameConflictError extends DomainError {
  constructor(message = 'Le jeu de cartes a été modifié simultanément, veuillez réessayer') {
    super(message);
  }
}
