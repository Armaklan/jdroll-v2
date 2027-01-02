import type { IForumRepository } from '../../repositories/forum.repository.js';
import type { IEventBus } from '../../events/event-bus.js';
import type { ForumPost, RawTopicDetail } from '../../types/index.js';
import type { CardGameCard } from '../../types/card-game.js';
import { canUserReadTopic } from '../../services/topic-access.service.js';
import {
  ForbiddenError,
  TopicClosedError,
  TopicNotFoundError,
  ValidationError,
} from '../../errors/domain.errors.js';
import { escapeHtml } from '../../utils/dice-roller.js';

/**
 * Conventions de publication de posts de topic pour le Jeu de cartes,
 * alignées sur CreatePostUseCase / RollDiceUseCase : validation du topic et
 * de ses droits, createPost générique (sans auteur), updateTopicLastPost,
 * markTopicAsRead et événement PostCreated (avec le bon campagneId, pour les
 * notifications et le WebSocket) — sans jamais supprimer le brouillon.
 */

/**
 * Valide que le topic existe, appartient à la campagne et que l'utilisateur
 * a le droit d'y publier une action de jeu de cartes.
 */
export async function assertCardGameTopicAccess(
  forumRepo: IForumRepository,
  params: { topicId: number; campaignId: number; userId: number }
): Promise<RawTopicDetail> {
  const topic = await forumRepo.findTopicById(params.topicId);
  if (!topic) {
    throw new TopicNotFoundError(`Le sujet avec l'identifiant ${params.topicId} n'existe pas`);
  }
  if (!topic.campagneId || topic.campagneId !== params.campaignId) {
    throw new ValidationError("Le sujet n'appartient pas à cette campagne");
  }

  const isMj = await forumRepo.userHasMjRights(params.campaignId, params.userId);

  if (Boolean(topic.isClosed) && !isMj) {
    throw new TopicClosedError('Ce sujet est fermé aux réponses');
  }

  const isPrivateVal = Number(topic.isPrivate || 0);
  if (isPrivateVal === 1) {
    if (!(await canUserReadTopic(forumRepo, topic, params.userId))) {
      throw new ForbiddenError("Vous n'êtes pas autorisé à jouer aux cartes dans ce sujet privé");
    }
  } else if (isPrivateVal === 0) {
    const isParticipant = isMj
      ? true
      : await forumRepo.isUserCampaignParticipant(params.campaignId, params.userId);
    if (!isMj && !isParticipant) {
      throw new ForbiddenError('Seuls les joueurs et le MJ peuvent jouer aux cartes dans ce sujet public');
    }
  }
  // isPrivateVal === 2 (Grand public) : tout le monde peut poster

  return topic;
}

/**
 * Contenu HTML d'un post de pioche en main : annonce l'action sans révéler
 * l'identité de la carte piochée.
 */
export function generateDrawPostContent(username: string, deckName?: string): string {
  const safeUsername = escapeHtml(username);
  const safeDeckName = deckName?.trim() ? escapeHtml(`Deck - ${deckName.trim()}`) : '';
  const deckHtml = safeDeckName
    ? ` <span class="text-xs font-normal text-slate-500">— ${safeDeckName}</span>`
    : '';
  return `
<div class="card-game-post card-game-draw p-2 my-2 text-slate-800">
  <div class="flex flex-wrap items-center gap-2 font-bold text-sm text-indigo-700">
    <span class="text-base">🃏</span>
    <span><span class="font-semibold text-slate-900">${safeUsername}</span> a pioché une carte${deckHtml}.</span>
  </div>
</div>`.trim();
}

/**
 * Contenu HTML d'un post de carte jouée : indique l'action et la carte
 * (libellé et image éventuelle), en mentionnant le propriétaire de la main
 * lorsque le MJ joue pour un autre membre. Tout est échappé.
 */
export function generatePlayPostContent(
  username: string,
  card: CardGameCard,
  targetUsername?: string,
  deckName?: string
): string {
  const safeUsername = escapeHtml(username);
  const safeLabel = escapeHtml(card.label);
  const safeTarget = targetUsername ? escapeHtml(targetUsername) : '';
  const safeDeckName = deckName?.trim() ? escapeHtml(`Deck - ${deckName.trim()}`) : '';
  const deckHtml = safeDeckName
    ? ` <span class="text-xs font-normal text-slate-500">— ${safeDeckName}</span>`
    : '';
  const imageHtml = card.imageUrl
    ? `
  <div class="mt-2">
    <img src="${escapeHtml(card.imageUrl)}" alt="${safeLabel}" class="max-h-40 rounded border border-slate-300" />
  </div>`
    : '';
  const targetHtml = safeTarget
    ? ` <span class="text-xs font-normal text-slate-500">— de la main de <span class="font-semibold text-slate-700">${safeTarget}</span></span>`
    : '';

  return `
<div class="card-game-post card-game-play p-2 my-2 text-slate-800">
  <div class="flex flex-wrap items-center gap-2 font-bold text-sm text-indigo-700">
    <span class="text-base">🃏</span>
    <span><span class="font-semibold text-slate-900">${safeUsername}</span> a joué la carte <span class="font-semibold text-slate-900">${safeLabel}</span></span>${deckHtml}${targetHtml}
  </div>${imageHtml}
</div>`.trim();
}

export interface CreateCardGamePostInput {
  topic: RawTopicDetail;
  campaignId: number;
  userId: number;
  content: string;
}

/**
 * Crée le post générique de l'action dans le topic, met à jour le dernier
 * post, marque le topic comme lu pour l'acteur et publie l'événement
 * PostCreated (campagneId de la campagne du jeu, userId = acteur).
 * Ne supprime pas le brouillon de l'utilisateur.
 */
export async function createCardGamePost(
  forumRepo: IForumRepository,
  eventBus: IEventBus,
  input: CreateCardGamePostInput
): Promise<ForumPost> {
  const postId = await forumRepo.createPost({
    topicId: input.topic.id,
    userId: null,
    persoId: null,
    content: input.content,
    editor: 0,
  });

  await forumRepo.updateTopicLastPost(input.topic.id, postId);
  await forumRepo.markTopicAsRead(input.topic.id, input.userId, postId);

  const post = await forumRepo.getPostById(postId, input.userId);
  if (!post) {
    throw new Error('Erreur lors de la récupération du message de jeu de cartes créé');
  }

  await eventBus.publish({
    name: 'PostCreated',
    postId,
    topicId: input.topic.id,
    campagneId: input.campaignId,
    userId: input.userId,
    topicTitle: input.topic.title,
    isPrivate: Number(input.topic.isPrivate || 0),
  });

  return post;
}
