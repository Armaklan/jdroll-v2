import type { IForumRepository } from '../repositories/forum.repository.js';

export interface TopicAccessSubject {
  id: number;
  isPrivate: number | boolean;
  campagneId?: number | null;
}

/**
 * Détermine si un utilisateur peut lire un sujet.
 *
 * Pour un sujet privé de campagne, la mention `can_read` ne suffit pas :
 * il faut aussi être MJ, participant actif ou observateur de la campagne.
 * Le forum général conserve sa règle historique basée uniquement sur `can_read`.
 */
export async function canUserReadTopic(
  forumRepo: IForumRepository,
  topic: TopicAccessSubject,
  userId?: number
): Promise<boolean> {
  if (Number(topic.isPrivate || 0) !== 1) {
    return true;
  }

  if (!userId || !forumRepo.isUserTopicCanRead) {
    return false;
  }

  if (topic.campagneId && topic.campagneId > 0) {
    const isMj = forumRepo.userHasMjRights
      ? await forumRepo.userHasMjRights(topic.campagneId, userId)
      : false;
    if (isMj) {
      return true;
    }

    const isCanRead = await forumRepo.isUserTopicCanRead(topic.id, userId);
    if (!isCanRead) {
      return false;
    }

    const isParticipant = forumRepo.isUserCampaignParticipant
      ? await forumRepo.isUserCampaignParticipant(topic.campagneId, userId)
      : false;
    if (isParticipant) {
      return true;
    }

    return forumRepo.isUserCampaignObserver
      ? await forumRepo.isUserCampaignObserver(topic.campagneId, userId)
      : false;
  }

  return forumRepo.isUserTopicCanRead(topic.id, userId);
}
