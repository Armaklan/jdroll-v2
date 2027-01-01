import type { ICampaignRepository } from '../../src/repositories/campaign.repository.js';
import type { IForumRepository } from '../../src/repositories/forum.repository.js';
import type { IUserRepository } from '../../src/repositories/user.repository.js';
import type { IFeatureRepository } from '../../src/repositories/feature.repository.js';
import { CampaignPermissionService } from '../../src/services/campaign-permission.service.js';
import { FeatureFlipService } from '../../src/usecases/feature/feature-flip.service.js';
import type { IEventBus } from '../../src/events/event-bus.js';
import type { DomainEvent } from '../../src/events/events.js';
import type {
  CampaignSummary,
  ForumPost,
  RawTopicDetail,
  User,
} from '../../src/types/index.js';

export const CAMPAIGN_ID = 10;
export const MJ_ID = 1;
export const PLAYER_ID = 2;
export const OTHER_PLAYER_ID = 3;

export interface FakeCampaignOptions {
  id?: number;
  mjId?: number;
  participantIds?: number[];
  assistantIds?: number[];
}

export function makeCampaignSummary(options: FakeCampaignOptions = {}): CampaignSummary {
  return {
    id: options.id ?? CAMPAIGN_ID,
    mjId: options.mjId ?? MJ_ID,
    mjUsername: 'mj',
    mjAvatar: '',
    name: 'Campagne test',
    banniere: '',
    systeme: 'D&D',
    univers: 'Fantasy',
    description: '',
    nbJoueurs: 4,
    nbJoueursActuel: 2,
    statut: 0,
    isArchived: false,
    isRecrutementOpen: true,
  };
}

export function makeCampaignRepo(options: FakeCampaignOptions = {}): ICampaignRepository {
  const campaign = makeCampaignSummary(options);
  const participantIds = new Set(options.participantIds ?? [PLAYER_ID, OTHER_PLAYER_ID]);
  const assistantIds = new Set(options.assistantIds ?? []);
  return {
    findById: async (id: number) => (id === campaign.id ? { ...campaign } : null),
    isUserCampaignParticipant: async (campaignId: number, userId: number) =>
      campaignId === campaign.id && participantIds.has(userId),
    isUserCampaignAssistant: async (campaignId: number, userId: number) =>
      campaignId === campaign.id && assistantIds.has(userId),
    findCampaignParticipants: async (campaignId: number) =>
      campaignId === campaign.id
        ? [...participantIds].map((id) => ({ id, username: `user${id}`, avatar: null }))
        : [],
  } as unknown as ICampaignRepository;
}

export interface FakeUser {
  id: number;
  username: string;
  avatar?: string | null;
}

export function makeUserRepo(users: FakeUser[]): IUserRepository {
  return {
    findById: async (id: number): Promise<User | null> => {
      const found = users.find((user) => user.id === id);
      if (!found) return null;
      return {
        id: found.id,
        username: found.username,
        mail: `user${found.id}@example.com`,
        avatar: found.avatar ?? '',
        description: '',
        profil: 0,
        titre: '',
        subscribe_date: '2026-01-01 00:00:00',
      };
    },
  } as unknown as IUserRepository;
}

export function makePermissionService(
  campaignRepo: ICampaignRepository,
  options: { assistantMjEnabled?: boolean } = {}
): CampaignPermissionService {
  const assistantMjEnabled = options.assistantMjEnabled ?? false;
  const featureRepo: IFeatureRepository = {
    findAll: async () => [],
    findByName: async (name: string) =>
      name === 'assistant-mj'
        ? { id: 1, name, description: '', enabled: assistantMjEnabled }
        : null,
    setEnabled: async () => {},
  };
  return new CampaignPermissionService(campaignRepo, new FeatureFlipService(featureRepo));
}

export interface FakeTopicOptions {
  id?: number;
  campagneId?: number | null;
  isPrivate?: number;
  isClosed?: number;
  title?: string;
}

export function makeTopic(options: FakeTopicOptions = {}): RawTopicDetail {
  return {
    id: options.id ?? 100,
    sectionId: 1,
    sectionTitle: 'Section',
    campagneId: options.campagneId === undefined ? CAMPAIGN_ID : options.campagneId,
    campaignTitle: 'Campagne test',
    title: options.title ?? 'Sujet test',
    stickable: 0,
    isPrivate: options.isPrivate ?? 0,
    isClosed: options.isClosed ?? 0,
    ordre: 1,
  };
}

/**
 * Faux repository de forum enregistrant les appels, pour vérifier les
 * conventions de publication (createPost, updateTopicLastPost,
 * markTopicAsRead, absence de suppression du brouillon).
 */
export class FakeForumRepository {
  topics: RawTopicDetail[] = [];
  posts: Array<{ id: number; topicId: number; userId: number | null; persoId: number | null; content: string; editor?: number }> = [];
  calls: string[] = [];
  mjUserIds: Set<number> = new Set([MJ_ID]);
  participantIds: Set<number> = new Set([PLAYER_ID, OTHER_PLAYER_ID]);
  observerIds: Set<number> = new Set();
  canReadUserIds: Set<number> = new Set();
  private nextPostId = 1;

  asRepository(): IForumRepository {
    return this as unknown as IForumRepository;
  }

  async findTopicById(topicId: number): Promise<RawTopicDetail | null> {
    return this.topics.find((topic) => topic.id === topicId) ?? null;
  }

  async userHasMjRights(_campagneId: number, userId: number): Promise<boolean> {
    return this.mjUserIds.has(userId);
  }

  async isUserCampaignParticipant(_campagneId: number, userId: number): Promise<boolean> {
    return this.participantIds.has(userId);
  }

  async isUserCampaignObserver(_campagneId: number, userId: number): Promise<boolean> {
    return this.observerIds.has(userId);
  }

  async isUserTopicCanRead(_topicId: number, userId: number): Promise<boolean> {
    return this.canReadUserIds.has(userId);
  }

  async createPost(data: { topicId: number; userId: number | null; persoId: number | null; content: string; editor?: number }): Promise<number> {
    this.calls.push('createPost');
    const id = this.nextPostId++;
    this.posts.push({ id, ...data });
    return id;
  }

  async updateTopicLastPost(topicId: number, postId: number | null): Promise<void> {
    this.calls.push(`updateTopicLastPost:${topicId}:${postId}`);
  }

  async markTopicAsRead(topicId: number, userId: number, postId: number): Promise<void> {
    this.calls.push(`markTopicAsRead:${topicId}:${userId}:${postId}`);
  }

  async deleteDraft(_topicId: number, _userId: number): Promise<void> {
    this.calls.push('deleteDraft');
  }

  async getPostById(postId: number, _userId?: number): Promise<ForumPost | null> {
    const found = this.posts.find((post) => post.id === postId);
    if (!found) return null;
    return {
      id: found.id,
      topicId: found.topicId,
      content: found.content,
      createDate: '2026-01-01 10:00:00',
      editor: found.editor ?? 0,
      user: {
        id: found.userId ?? 0,
        username: found.userId ? `user${found.userId}` : 'Système',
        avatar: '',
        profil: 0,
      },
      perso: null,
      isRead: true,
    };
  }
}

export class FakeEventBus implements IEventBus {
  published: DomainEvent[] = [];

  async publish<T extends DomainEvent>(event: T): Promise<void> {
    this.published.push(event);
  }

  subscribe(): void {}
  unsubscribe(): void {}
  clearHandlers(): void {}
}
