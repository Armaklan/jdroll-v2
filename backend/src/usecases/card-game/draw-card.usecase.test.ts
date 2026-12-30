import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DrawCardUseCase } from './draw-card.usecase.js';
import {
  CampaignNotFoundError,
  CardGameConflictError,
  CardGameNotFoundError,
  EmptyDeckError,
  ForbiddenError,
  TopicNotFoundError,
  ValidationError,
} from '../../errors/domain.errors.js';
import {
  InMemoryCardGameRepository,
  makeCardGameRecord,
  makeCardGameState,
  makeSettings,
} from '../../../test/helpers/in-memory-card-game.repository.js';
import {
  CAMPAIGN_ID,
  MJ_ID,
  PLAYER_ID,
  FakeEventBus,
  FakeForumRepository,
  makeCampaignRepo,
  makePermissionService,
  makeTopic,
  makeUserRepo,
} from '../../../test/helpers/card-game-fakes.js';

const FIXED_NOW = '2026-01-01T10:00:00.000Z';
const USERS = [
  { id: MJ_ID, username: 'mj' },
  { id: PLAYER_ID, username: 'alice' },
];

describe('DrawCardUseCase', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let forum: FakeForumRepository;
  let eventBus: FakeEventBus;
  let useCase: DrawCardUseCase;

  function buildUseCase(options: {
    campaign?: Parameters<typeof makeCampaignRepo>[0];
    users?: Array<{ id: number; username: string }>;
    assistantMjEnabled?: boolean;
  } = {}): DrawCardUseCase {
    const campaignRepo = makeCampaignRepo(options.campaign);
    return new DrawCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo, { assistantMjEnabled: options.assistantMjEnabled }),
      forum.asRepository(),
      makeUserRepo(options.users ?? USERS),
      eventBus,
      () => FIXED_NOW
    );
  }

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
    forum = new FakeForumRepository();
    eventBus = new FakeEventBus();
    forum.topics.push(makeTopic({ id: 100 }));
    useCase = buildUseCase();
  });

  function seedRecord(overrides: Parameters<typeof makeCardGameRecord>[0] = {}) {
    cardGameRepo.records.push(
      makeCardGameRecord({
        state: makeCardGameState({ drawPile: ['c1', 'c2', 'c3'] }),
        ...overrides,
      })
    );
  }

  it("refuse un non-membre, une campagne inexistante et un jeu non configuré", async () => {
    seedRecord();
    await assert.rejects(() => useCase.execute({ campaignId: CAMPAIGN_ID, userId: 99 }), ForbiddenError);

    const orphanUseCase = buildUseCase({ campaign: { id: 999 } });
    await assert.rejects(
      () => orphanUseCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      CampaignNotFoundError
    );

    cardGameRepo.records.length = 0;
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      CardGameNotFoundError
    );
  });

  it('avec main activée, tire la carte du dessus dans la main de l appelant', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    assert.equal(result.post, null);

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1'] });
    assert.deepEqual(record.state.handRoles, { '2': 'player' }, 'le role de la main est renseigne au tirage');
    assert.deepEqual(record.state.drawPile, ['c2', 'c3']);
    assert.deepEqual(record.state.discardPile, []);
    assert.deepEqual(record.state.plays, [], 'piocher en main ne crée pas d entrée d historique');
    assert.equal(forum.posts.length, 0);
  });

  it('avec main activée et topicId, crée un post générique sans révéler la carte', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 100 });

    assert.ok(result.post);
    assert.equal(result.post.id, 1);
    assert.match(result.post.content, /a pioché une carte/);
    assert.doesNotMatch(result.post.content, /Carte 1/, 'le post ne révèle pas l identité de la carte');
    assert.equal(forum.posts[0].userId, null);
    assert.ok(forum.calls.includes('updateTopicLastPost:100:1'));
    assert.ok(forum.calls.includes(`markTopicAsRead:100:${PLAYER_ID}:1`));
    assert.ok(!forum.calls.includes('deleteDraft'));

    const event = eventBus.published[0];
    assert.equal(event.name, 'PostCreated');
    if (event.name === 'PostCreated') {
      assert.equal(event.campagneId, CAMPAIGN_ID);
      assert.equal(event.userId, PLAYER_ID);
      assert.equal(event.postId, 1);
      assert.equal(event.topicId, 100);
    }

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1'] });
    assert.deepEqual(record.state.handRoles, { '2': 'player' });
    assert.deepEqual(record.state.plays, []);
  });

  it('sans main, tire et joue immédiatement : défausse + historique', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    assert.equal(result.post, null);

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, {});
    assert.deepEqual(record.state.drawPile, ['c2', 'c3']);
    assert.deepEqual(record.state.discardPile, ['c1']);
    assert.deepEqual(record.state.plays, [
      {
        id: 1,
        userId: PLAYER_ID,
        username: 'alice',
        cardId: 'c1',
        createdAt: FIXED_NOW,
        topicId: null,
        postId: null,
      },
    ]);
    assert.equal(record.state.nextPlayId, 2);
  });

  it('sans main et avec topicId, le post révèle la carte et l historique lie le post', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 100 });

    assert.ok(result.post);
    assert.match(result.post.content, /a joué la carte/);
    assert.match(result.post.content, /Carte 1/);

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.plays, [
      {
        id: 1,
        userId: PLAYER_ID,
        username: 'alice',
        cardId: 'c1',
        createdAt: FIXED_NOW,
        topicId: 100,
        postId: 1,
      },
    ]);

    const event = eventBus.published[0];
    assert.equal(event.name, 'PostCreated');
    if (event.name === 'PostCreated') {
      assert.equal(event.campagneId, CAMPAIGN_ID);
      assert.equal(event.userId, PLAYER_ID);
      assert.equal(event.postId, 1);
    }
  });

  it('leve EmptyDeckError quand la pioche est vide, en demandant de mélanger la défausse', async () => {
    seedRecord({ state: makeCardGameState({ drawPile: [], discardPile: ['c1', 'c2'] }) });

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      (error: unknown) => {
        assert.ok(error instanceof EmptyDeckError);
        assert.match((error as Error).message, /mélanger la défausse/);
        return true;
      }
    );
  });

  it('le MJ pioche dans sa propre main selon mjHandEnabled et y enregistre le role mj', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true, mjHandEnabled: true }) });
    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID });
    let record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '1': ['c1'] }, 'main MJ activée : la carte va dans la main du MJ');
    assert.deepEqual(record.state.handRoles, { '1': 'mj' }, 'le role mj est renseigne au tirage');

    cardGameRepo.records.length = 0;
    seedRecord({ settings: makeSettings({ playersHandEnabled: true, mjHandEnabled: false }) });
    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID });
    record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, {}, 'main MJ désactivée : le MJ joue immédiatement');
    assert.deepEqual(record.state.handRoles, {}, 'aucune main creee : aucun role enregistre');
    assert.deepEqual(record.state.discardPile, ['c1']);
    assert.equal(record.state.plays[0].userId, MJ_ID);
  });

  it('valide le topic : inexistant ou appartenant à une autre campagne', async () => {
    seedRecord();
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 999 }),
      TopicNotFoundError
    );

    forum.topics.push(makeTopic({ id: 200, campagneId: 777 }));
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 200 }),
      ValidationError
    );
  });

  it('échappe le username dans le post généré', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });
    const maliciousUseCase = buildUseCase({ users: [{ id: PLAYER_ID, username: '<script>alert(1)</script>' }] });

    const result = await maliciousUseCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 100 });

    assert.ok(result.post);
    assert.doesNotMatch(result.post.content, /<script>/);
    assert.match(result.post.content, /&lt;script&gt;/);
  });

  it('propage un conflit de version optimiste', async () => {
    seedRecord();
    const originalUpdate = cardGameRepo.update.bind(cardGameRepo);
    cardGameRepo.update = async (id, data, expectedVersion) => {
      cardGameRepo.records[0].version += 1;
      return originalUpdate(id, data, expectedVersion);
    };

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      CardGameConflictError
    );
  });

  it('regression conflit+topic : un conflit au premier CAS ne cree ni post ni evenement', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });
    const originalUpdate = cardGameRepo.update.bind(cardGameRepo);
    cardGameRepo.update = async (id, data, expectedVersion) => {
      // Modification concurrente entre la lecture et le premier CAS
      cardGameRepo.records[0].version += 1;
      return originalUpdate(id, data, expectedVersion);
    };

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 100 }),
      CardGameConflictError
    );

    assert.equal(forum.posts.length, 0, 'aucun post ne doit etre cree');
    assert.equal(forum.calls.includes('createPost'), false);
    assert.equal(eventBus.published.length, 0, 'aucun evenement ne doit etre publie');
  });

  it('liaison du postId en second CAS best-effort : un conflit y est avale sans faire echouer l action', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });
    const originalUpdate = cardGameRepo.update.bind(cardGameRepo);
    let updateCount = 0;
    cardGameRepo.update = async (id, data, expectedVersion) => {
      updateCount += 1;
      if (updateCount === 2) {
        // Conflit sur le second CAS (liaison du postId)
        throw new CardGameConflictError();
      }
      return originalUpdate(id, data, expectedVersion);
    };

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, topicId: 100 });

    assert.ok(result.post, 'le post est cree malgre le conflit de liaison');
    assert.equal(eventBus.published.length, 1, 'evenement PostCreated publie');
    assert.equal(eventBus.published[0].name, 'PostCreated');

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.discardPile, ['c1'], 'action persistee');
    assert.equal(record.state.plays.length, 1);
    assert.equal(record.state.plays[0].topicId, 100);
    assert.equal(record.state.plays[0].postId, null, 'la liaison postId est perdue mais ne fait pas echouer l action');
  });
});
