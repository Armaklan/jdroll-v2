import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { RollDiceUseCase } from './roll-dice.usecase.js';
import { IForumRepository } from '../../repositories/forum.repository.js';
import { IDicerRepository, DicerRoll } from '../../repositories/dicer.repository.js';
import { IUserRepository } from '../../repositories/user.repository.js';
import {
  TopicNotFoundError,
  TopicClosedError,
  ForbiddenError,
  ValidationError,
} from '../../errors/domain.errors.js';
import { RawTopicDetail, ForumPost } from '../../types/index.js';

describe('RollDiceUseCase', () => {
  let useCase: RollDiceUseCase;
  let mockForumRepo: IForumRepository;
  let mockDicerRepo: IDicerRepository;
  let mockUserRepo: IUserRepository;

  const mockTopic: RawTopicDetail = {
    id: 10,
    sectionId: 1,
    sectionTitle: 'RP Acte 1',
    campagneId: 100,
    campaignTitle: 'Campagne Epique',
    title: 'Discussion en taverne',
    stickable: 0,
    isPrivate: 0,
    isClosed: 0,
    ordre: 1,
  };

  let createdPosts: any[] = [];
  let createdRolls: any[] = [];
  let updatedLastPosts: Map<number, number> = new Map();
  let readPosts: Map<string, number> = new Map();

  // RNG déterministe qui retourne 0.5 (d6 -> 4)
  const fixedRng = () => 0.5;

  beforeEach(() => {
    createdPosts = [];
    createdRolls = [];
    updatedLastPosts = new Map();
    readPosts = new Map();

    mockDicerRepo = {
      createRoll: async (data): Promise<number> => {
        const id = createdRolls.length + 1;
        createdRolls.push({ id, ...data });
        return id;
      },
      getRollById: async (id: number): Promise<DicerRoll | null> => {
        const r = createdRolls.find((item) => item.id === id);
        if (!r) return null;
        return {
          id: r.id,
          userId: r.userId,
          campagneId: r.campagneId,
          createDate: new Date().toISOString(),
          result: r.result,
          description: r.description,
        };
      },
      getRollWithUserById: async () => null,
      getRecentRollsByCampaign: async () => [],
    };

    mockForumRepo = {
      findSectionsByCampaignId: async () => [],
      findSectionById: async () => null,
      createSection: async () => 1,
      updateSection: async () => {},
      getMaxSectionOrdre: async () => 0,
      reorderSections: async () => {},
      createTopic: async () => 1,
      updateTopic: async () => {},
      getMaxTopicOrdre: async () => 0,
      reorderTopics: async () => {},
      findTopicById: async (topicId: number): Promise<RawTopicDetail | null> => {
        if (topicId === 10) return { ...mockTopic };
        if (topicId === 99) return { ...mockTopic, id: 99, isClosed: 1 };
        if (topicId === 21) return { ...mockTopic, id: 21, campagneId: null, isClosed: 1 };
        if (topicId === 20) return { ...mockTopic, id: 20, campagneId: null };
        return null;
      },
      countPostsByTopicId: async () => 5,
      findPostsByTopicId: async () => [],
      getUserLastReadPostId: async () => null,
      findFirstUnreadPost: async () => null,
      findFirstPost: async () => null,
      countPostsAfterPostId: async () => 0,
      getPostById: async (postId: number): Promise<ForumPost | null> => {
        const found = createdPosts.find((p) => p.id === postId);
        if (!found) return null;
        return {
          id: found.id,
          topicId: found.topicId,
          content: found.content,
          createDate: new Date().toISOString(),
          editor: 0,
          user: {
            id: found.userId ?? 0,
            username: found.userId ? `User_${found.userId}` : 'Système',
            avatar: '',
            profil: 0,
            titre: '',
          },
          perso: null,
          isRead: true,
        };
      },
      createPost: async (data): Promise<number> => {
        const id = createdPosts.length + 1;
        createdPosts.push({ id, ...data });
        return id;
      },
      updateTopicLastPost: async (topicId: number, postId: number) => {
        updatedLastPosts.set(topicId, postId);
      },
      markTopicAsRead: async (topicId: number, userId: number, postId: number) => {
        readPosts.set(`${topicId}-${userId}`, postId);
      },
      findCampaignPersos: async () => [],
      findUserCampaignPersos: async () => [],
      userHasMjRights: async (campagneId: number, userId: number) => {
        return campagneId === 100 && userId === 1; // MJ = 1
      },
      isUserCampaignParticipant: async (campagneId: number, userId: number) => {
        return campagneId === 100 && (userId === 2 || userId === 3); // Joueurs = 2, 3
      },
      findPersoById: async () => null,
      getTopicCanReadUsers: async () => [],
      getCanReadUsersByTopicIds: async () => new Map(),
      setTopicCanReadUsers: async () => {},
      isUserTopicCanRead: async () => false,
    };

    mockUserRepo = {
      findById: async (id: number) => {
        if (id === 1) return { id: 1, username: 'MJ_User', mail: '', avatar: '', description: '', profil: 0, titre: '', subscribe_date: '' };
        if (id === 2) return { id: 2, username: 'Player_One', mail: '', avatar: '', description: '', profil: 0, titre: '', subscribe_date: '' };
        if (id === 42) return { id: 42, username: 'GeneralUser', mail: '', avatar: '', description: '', profil: 0, titre: '', subscribe_date: '' };
        return null;
      },
      findByUsernameOrEmail: async () => null,
      findByUsernames: async () => [],
      searchByUsername: async () => [],
      existsByUsernameOrEmail: async () => false,
      create: async () => { throw new Error('not implemented'); },
      updateProfile: async () => { throw new Error('not implemented'); },
      updateNotificationSettings: async () => { throw new Error('not implemented'); },
      updatePassword: async () => {},
      updateLastAction: async () => {},
      findLastActionDateByUser: async () => null,
      findLatestRegistrations: async () => [],
      findUpcomingBirthdays: async () => [],
      findMembersWithAtLeastOnePost: async () => [],
    };

    useCase = new RollDiceUseCase(mockForumRepo, mockDicerRepo, fixedRng, undefined, mockUserRepo);
  });

  it('exécute un jet de dé avec succès, insère dans dicer et crée un post sans user_id en auteur', async () => {
    const result = await useCase.execute({
      topicId: 10,
      userId: 2,
      formula: '3d6 + 3',
      description: 'Jet de force',
    });

    assert.ok(result);
    assert.strictEqual(result.rollId, 1);
    assert.strictEqual(createdRolls.length, 1);
    assert.strictEqual(createdRolls[0].userId, 2);
    assert.strictEqual(createdRolls[0].campagneId, 100);
    assert.strictEqual(createdRolls[0].description, 'Jet de force');

    assert.strictEqual(createdPosts.length, 1);
    assert.strictEqual(createdPosts[0].topicId, 10);
    assert.strictEqual(createdPosts[0].userId, null); // Pas d'user id en auteur !
    assert.strictEqual(createdPosts[0].persoId, null);
    assert.ok(createdPosts[0].content.includes('Jet de force'));
    assert.ok(createdPosts[0].content.includes('3d6 + 3'));
    assert.ok(createdPosts[0].content.includes('Player_One')); // Nom de l'auteur dans le post

    assert.strictEqual(updatedLastPosts.get(10), 1);
    assert.strictEqual(readPosts.get('10-2'), 1);
  });

  it('affiche le nom de l\'auteur dans le contenu du post généré', async () => {
    await useCase.execute({
      topicId: 10,
      userId: 2,
      formula: '1d20',
      description: 'Jet de discrétion',
    });

    assert.strictEqual(createdPosts.length, 1);
    assert.ok(createdPosts[0].content.includes('Player_One'));
  });

  it('permet à n’importe quel utilisateur authentifié de lancer des dés dans le forum général', async () => {
    const result = await useCase.execute({
      topicId: 20,
      userId: 42,
      formula: '1d20',
      description: 'Test forum général',
    });

    assert.ok(result);
    assert.strictEqual(createdRolls[0].campagneId, 0);
  });

  it('interdit à un non-participant de lancer des dés dans une campagne', async () => {
    await assert.rejects(
      useCase.execute({
        topicId: 10,
        userId: 999, // Inconnu
        formula: '1d20',
        description: 'Triche',
      }),
      ForbiddenError
    );
  });

  it('permet au MJ de lancer les dés dans un sujet fermé', async () => {
    const result = await useCase.execute({
      topicId: 99,
      userId: 1, // MJ
      formula: '1d20',
      description: 'Jet MJ sur sujet fermé',
    });

    assert.ok(result);
    assert.strictEqual(createdPosts.length, 1);
    assert.strictEqual(createdPosts[0].topicId, 99);
  });

  it('interdit le jet à un joueur dans un sujet fermé', async () => {
    await assert.rejects(
      useCase.execute({
        topicId: 99,
        userId: 2, // Joueur
        formula: '1d20',
        description: 'Sujet fermé',
      }),
      TopicClosedError
    );
  });

  it('permet à un admin de lancer les dés dans un sujet fermé du forum général', async () => {
    const result = await useCase.execute({
      topicId: 21,
      userId: 10, // Admin
      formula: '1d20',
      description: 'Jet admin sur sujet fermé',
      userProfil: 2,
    });

    assert.ok(result);
    assert.strictEqual(createdPosts[0].topicId, 21);
  });

  it('interdit le jet à un utilisateur standard dans un sujet fermé du forum général', async () => {
    await assert.rejects(
      useCase.execute({
        topicId: 21,
        userId: 2,
        formula: '1d20',
        description: 'Sujet fermé',
        userProfil: 0,
      }),
      TopicClosedError
    );
  });

  it('interdit un jet privé à un ancien participant encore dans can_read', async () => {
    mockForumRepo.findTopicById = async () => ({ ...mockTopic, isPrivate: 1 });
    mockForumRepo.isUserTopicCanRead = async () => true;
    mockForumRepo.isUserCampaignParticipant = async () => false;

    await assert.rejects(
      useCase.execute({ topicId: 10, userId: 2, formula: '1d20' }),
      ForbiddenError
    );
  });

  it('autorise un jet privé à un observateur associé', async () => {
    mockForumRepo.findTopicById = async () => ({ ...mockTopic, isPrivate: 1 });
    mockForumRepo.isUserTopicCanRead = async () => true;
    mockForumRepo.isUserCampaignParticipant = async () => false;
    mockForumRepo.isUserCampaignObserver = async () => true;

    const result = await useCase.execute({ topicId: 10, userId: 2, formula: '1d20' });

    assert.equal(result.post.topicId, 10);
  });

  it('lève une TopicNotFoundError si le topic n’existe pas', async () => {
    await assert.rejects(
      useCase.execute({
        topicId: 404,
        userId: 1,
        formula: '1d20',
      }),
      TopicNotFoundError
    );
  });

  it('lève une ValidationError si la formule est vide ou invalide', async () => {
    await assert.rejects(
      useCase.execute({
        topicId: 10,
        userId: 1,
        formula: '',
      }),
      ValidationError
    );

    await assert.rejects(
      useCase.execute({
        topicId: 10,
        userId: 1,
        formula: 'invalid_formula',
      }),
      ValidationError
    );
  });
});
