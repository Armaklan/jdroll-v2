import {
  CardDeckType,
  CardGameDeckConfigPayload,
  CardGameDeckView,
  CardGameDecksUpdatePayload,
  CardGameHand,
  CardGameSettings,
  CardGameUpdatePayload,
  CardGameView,
} from '../types/card-game';

/**
 * Logique pure de la fonctionnalité « Jeu de cartes » (flag `card-games`).
 * Indépendante des maps tactiques « Cartes ».
 */

export const CARD_GAME_FEATURE_FLAG = 'card-games';

export const CARD_GAME_EXPERIMENTAL_WARNING =
  'Cette fonctionnalité est encore expérimentale.';

export const CARD_GAME_MAX_CUSTOM_CARDS = 200;

export const CARD_DECK_TYPE_LABELS: Record<CardDeckType, string> = {
  '32': 'Jeu de 32 cartes',
  '54': 'Jeu de 54 cartes (avec jokers)',
  tarot: 'Tarot (78 cartes)',
  custom: 'Jeu personnalisé',
};

/** Choix proposés dans l'administration (« none » = aucune association). */
export type CardGameDeckChoice = 'none' | CardDeckType;

export const CARD_GAME_DECK_CHOICES: Array<{ value: CardGameDeckChoice; label: string }> = [
  { value: 'none', label: 'Aucun jeu de cartes' },
  { value: '32', label: CARD_DECK_TYPE_LABELS['32'] },
  { value: '54', label: CARD_DECK_TYPE_LABELS['54'] },
  { value: 'tarot', label: CARD_DECK_TYPE_LABELS.tarot },
  { value: 'custom', label: CARD_DECK_TYPE_LABELS.custom },
];

export function getDeckTypeLabel(deckType: CardDeckType | null): string | null {
  if (!deckType) return null;
  return CARD_DECK_TYPE_LABELS[deckType] ?? null;
}

export interface CustomCardRow {
  label: string;
  imageUrl: string;
}

/**
 * Valide l'image d'une carte personnalisée côté frontend :
 * - URL HTTP(S) absolue ;
 * - chemin local sûr `/files/...` (uploads campagne) ou `/api/card-images/...`
 *   (images standard servies par le backend), sans traversée de répertoire
 *   (`..`), sans backslash ni espace.
 * Tout le reste (javascript:, data:, ftp:, chemins relatifs, //host, autres
 * chemins /api/, ...) est refusé.
 */
export function isValidCustomCardImage(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (/^https?:\/\/\S+$/i.test(v)) return true;
  const SAFE_LOCAL_PREFIXES = ['/files/', '/api/card-images/'];
  for (const prefix of SAFE_LOCAL_PREFIXES) {
    if (v.startsWith(prefix)) {
      const rest = v.slice(prefix.length);
      if (!rest) return false;
      if (rest.includes('..') || rest.includes('\\')) return false;
      if (/\s/.test(rest)) return false;
      return true;
    }
  }
  return false;
}

/**
 * Valide les cartes d'un deck personnalisé :
 * au moins 1 carte, maximum 200, libellé et image requis pour chaque carte,
 * image au format URL HTTP(S) ou chemin /files/ sûr.
 * Retourne un message d'erreur, ou null si la saisie est valide.
 */
export function validateCustomCards(cards: CustomCardRow[]): string | null {
  const filled = cards.filter(
    (c) => c.label.trim().length > 0 || c.imageUrl.trim().length > 0
  );
  if (filled.length === 0) {
    return 'Un jeu personnalisé requiert au moins une carte.';
  }
  if (filled.length > CARD_GAME_MAX_CUSTOM_CARDS) {
    return `Un jeu personnalisé ne peut pas dépasser ${CARD_GAME_MAX_CUSTOM_CARDS} cartes.`;
  }
  for (let i = 0; i < filled.length; i += 1) {
    if (!filled[i].label.trim()) {
      return `Le libellé de la carte ${i + 1} est requis.`;
    }
    if (!filled[i].imageUrl.trim()) {
      return `L'image de la carte ${i + 1} est requise.`;
    }
    if (!isValidCustomCardImage(filled[i].imageUrl)) {
      return `L'image de la carte ${i + 1} doit être une URL HTTP(S) ou un chemin /files/ ou /api/card-images/ valide.`;
    }
  }
  return null;
}

export interface BuildCardGameUpdatePayloadInput {
  deckChoice: CardGameDeckChoice;
  customCards: CustomCardRow[];
  settings: CardGameSettings;
}

/**
 * Construit le corps de la route PUT /api/campaigns/:campaignId/card-game.
 * - « none » → deckType null (supprime l'association), sans cartes custom ;
 * - deck standard → deckType seul ;
 * - deck custom → cartes nettoyées (lignes vides ignorées, valeurs trimmées).
 */
export function buildCardGameUpdatePayload(
  input: BuildCardGameUpdatePayloadInput
): CardGameUpdatePayload {
  const { deckChoice, customCards, settings } = input;
  const base = {
    playersHandEnabled: settings.playersHandEnabled,
    playersHandPublic: settings.playersHandPublic,
    mjHandEnabled: settings.mjHandEnabled,
    mjHandPublic: settings.mjHandPublic,
  };

  if (deckChoice === 'none') {
    return { deckType: null, ...base };
  }

  if (deckChoice === 'custom') {
    return {
      deckType: 'custom',
      customCards: customCards
        .filter((c) => c.label.trim().length > 0 || c.imageUrl.trim().length > 0)
        .map((c) => ({ label: c.label.trim(), imageUrl: c.imageUrl.trim() })),
      ...base,
    };
  }

  return { deckType: deckChoice, ...base };
}

export interface BuildCardGameDecksUpdatePayloadInput {
  id?: number;
  name: string;
  deckChoice: CardDeckType;
  customCards: CustomCardRow[];
  handEnabled: boolean;
  playersHandPublic: boolean;
  mjHandPublic: boolean;
  isPrivate: boolean;
  allowedUserIds: number[];
  discardEnabled: boolean;
}

/** Construit le contrat PUT multi-decks sans toucher à l'ancien builder legacy. */
export function buildCardGameDecksUpdatePayload(
  decks: BuildCardGameDecksUpdatePayloadInput[]
): CardGameDecksUpdatePayload {
  return {
    decks: decks.map((deck): CardGameDeckConfigPayload => {
      const payload: CardGameDeckConfigPayload = {
        ...(deck.id !== undefined ? { id: deck.id } : {}),
        name: deck.name.trim(),
        deckType: deck.deckChoice,
        handEnabled: deck.handEnabled,
        playersHandPublic: deck.playersHandPublic,
        mjHandPublic: deck.mjHandPublic,
        isPrivate: deck.isPrivate,
        allowedUserIds: [...deck.allowedUserIds],
        discardEnabled: deck.discardEnabled !== false,
      };
      if (deck.deckChoice === 'custom') {
        payload.customCards = deck.customCards
          .filter((card) => card.label.trim().length > 0 || card.imageUrl.trim().length > 0)
          .map((card) => ({ label: card.label.trim(), imageUrl: card.imageUrl.trim() }));
      }
      return payload;
    }),
  };
}

/** Lit le nouveau contrat tout en acceptant une ancienne vue mono-deck. */
export function getCardGameDecks(game: CardGameView | null): CardGameDeckView[] {
  if (!game) return [];
  return game.decks ?? [game];
}

export function getDeckTabLabel(deck: CardGameDeckView, _index: number): string {
  const name = (deck.name ?? '').trim() || `Sans nom ${deck.id}`;
  return `Deck - ${name}`;
}

export function isDiscardEnabled(settings: CardGameSettings): boolean {
  return settings.discardEnabled !== false;
}

export function getNonEmptyHands<T extends CardGameHand>(hands: T[]): T[] {
  return hands.filter((hand) => hand.cards.length > 0);
}

export interface CardGameViewer {
  userId: number;
  isMj: boolean;
}

/**
 * Détermine si le viewer peut voir le contenu (les cartes) d'une main.
 * Défense en profondeur côté affichage : le backend filtre déjà les mains
 * (il masque les mains désactivées dans l'API), mais on ne rend jamais une
 * main désactivée ni les libellés d'une main non visible.
 * - PREMIER GARDE : une main désactivée (`handEnabled` false) est invisible
 *   pour TOUS — y compris son propriétaire et le MJ ;
 * - sa propre main active : visible par son propriétaire ;
 * - le MJ : voit toutes les mains actives ;
 * - un autre joueur : uniquement si la main est active (`handEnabled`)
 *   ET publique (réglage joueurs ou MJ selon le propriétaire de la main).
 */
export function isHandVisibleToViewer(
  hand: CardGameHand,
  settings: CardGameSettings,
  viewer: CardGameViewer
): boolean {
  if (!hand.handEnabled) return false;
  if (hand.userId === viewer.userId) return true;
  if (viewer.isMj) return true;
  if (hand.isMj) {
    return settings.mjHandPublic;
  }
  return settings.playersHandPublic;
}

export interface CanActOnHandInput {
  hand: CardGameHand;
  /** True si c'est la main du viewer lui-même. */
  isOwn: boolean;
  /** `ownHandEnabled` de la vue de jeu (dépend du rôle de l'appelant). */
  ownHandEnabled: boolean;
  /** `canManage` de la vue de jeu (MJ / admin). */
  canManage: boolean;
}

/**
 * Détermine si des actions (jouer / défausser) sont proposées sur une main.
 * - une main désactivée (`handEnabled` false) ne propose AUCUNE action
 *   (elle n'est d'ailleurs visible de personne, voir isHandVisibleToViewer) ;
 * - sa propre main : actions si `handEnabled` ET `ownHandEnabled` ;
 * - la main d'un autre membre : actions réservées au MJ (`canManage`)
 *   et si la main est activée.
 */
export function canActOnHand(input: CanActOnHandInput): boolean {
  if (!input.hand.handEnabled) return false;
  if (input.isOwn) return input.ownHandEnabled;
  return input.canManage;
}

/** Identifiant de test générique pour une tuile face cachée : ne fuit
 *  jamais l'identifiant de la carte. */
export const CARD_GAME_FACEDOWN_TESTID = 'card-game-card-facedown';

/** Titre générique pour une tuile face cachée : ne fuit jamais le libellé. */
export const CARD_GAME_FACEDOWN_TITLE = 'Carte face cachée';

/**
 * Identifiant de test d'une tuile de carte. Face cachée, l'identifiant
 * générique est utilisé quoi qu'il arrive (jamais l'id de la carte).
 */
export function getCardTileTestId(faceDown: boolean, testId?: string): string | undefined {
  if (faceDown) return CARD_GAME_FACEDOWN_TESTID;
  return testId;
}

/**
 * Titre (infobulle) d'une tuile de carte. Face cachée, titre générique
 * (jamais le libellé de la carte).
 */
export function getCardTileTitle(label: string, faceDown: boolean): string {
  return faceDown ? CARD_GAME_FACEDOWN_TITLE : label;
}

export interface CardGameAdminUser {
  id: number;
  profil?: number | null;
}

/**
 * Accès à l'onglet d'administration « Jeu de cartes » : réservé au MJ
 * propriétaire (`user.id === mjId`) ou à un administrateur du site
 * (profil 2), comme le PUT backend. Un simple profil 1 non propriétaire
 * (assistant MJ, membre) n'y a pas accès.
 */
export function canAccessCardGameAdmin(
  user: CardGameAdminUser | null | undefined,
  mjId: number | null | undefined
): boolean {
  if (!user || !mjId) return false;
  return user.id === mjId || user.profil === 2;
}

export interface ShouldShowCardGameLinkInput {
  isFeatureEnabled: boolean;
  isFeaturesLoading: boolean;
  isCampaignMember: boolean;
  isGameLoading: boolean;
  hasGame: boolean;
}

/**
 * Le lien « Jeu de cartes » (header, footer, recherche flottante) n'apparaît
 * que si le flag est actif, que l'utilisateur est membre de la campagne et
 * qu'un jeu est configuré. Jamais pendant les chargements.
 */
export function shouldShowCardGameLink(input: ShouldShowCardGameLinkInput): boolean {
  return (
    input.isFeatureEnabled &&
    !input.isFeaturesLoading &&
    input.isCampaignMember &&
    !input.isGameLoading &&
    input.hasGame
  );
}

/** Retourne la main de l'utilisateur courant dans la vue de jeu, si présente. */
export function getOwnHand(
  game: CardGameDeckView | null,
  userId: number
): CardGameHand | null {
  if (!game) return null;
  return game.hands.find((h) => h.userId === userId) ?? null;
}
