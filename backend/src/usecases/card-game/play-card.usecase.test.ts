import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PlayCardUseCase } from './play-card.usecase.js';
import {
  CardGameConflictError,
  CardGameNotFoundError,
  CardNotInHandError,
  EmptyDeckError,
  ForbiddenError,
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
  OTHER_PLAYER_ID,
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
  { id: OTHER_PLAYER_ID, username: 'bob' },
];

describe('PlayCardUseCase', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let forum: FakeForumRepository;
  let eventBus: FakeEventBus;
  let useCase: PlayCardUseCase;

  function buildUseCase(options: {
    campaign?: Parameters<typeof makeCampaignRepo>[0];
    assistantMjEnabled?: boolean;
  } = {}): PlayCardUseCase {
    const campaignRepo = makeCampaignRepo(options.campaign);
    return new PlayCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo, { assistantMjEnabled: options.assistantMjEnabled }),
      forum.asRepository(),
      makeUserRepo(USERS),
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
        state: makeCardGameState({
          cards: [
            { id: 'c1', label: 'Carte 1', imageUrl: null },
            { id: 'c2', label: 'Carte 2', imageUrl: null },
            { id: 'c3', label: 'Carte 3', imageUrl: null },
            { id: 'c4', label: 'Carte 4', imageUrl: null },
          ],
          drawPile: ['c4'],
          hands: { '2': ['c1', 'c2'], '3': ['c3'] },
          handRoles: { '2': 'player', '3': 'player' },
        }),
        ...overrides,
      })
    );
  }

  it("refuse un jeu non configuré", async () => {
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1' }),
      CardGameNotFoundError
    );
  });

  it('avec main activée, exige cardId et une carte présente dans la main de l appelant', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ValidationError
    );
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c3' }),
      CardNotInHandError
    );
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'inexistante' }),
      CardNotInHandError
    );
  });

  it('joue une carte de sa main : défausse, historique, main mise à jour', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1' });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    assert.equal(result.post, null);

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c2'], '3': ['c3'] });
    assert.deepEqual(record.state.discardPile, ['c1']);
    assert.deepEqual(record.state.drawPile, ['c4'], 'la pioche n est pas touchée');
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
  });

  it('supprime l entrée de main lorsqu elle devient vide mais conserve l historique du role', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: OTHER_PLAYER_ID, cardId: 'c3' });

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'] });
    assert.deepEqual(record.state.handRoles, { '2': 'player', '3': 'player' }, 'handRoles est un historique conserve');
  });

  it("n'ignore jamais un cardId fourni lorsque la main est desactivee", async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1' }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.match((error as Error).message, /main.*pas activée/i);
        return true;
      }
    );

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.drawPile, ['c4'], 'aucune pioche immediate ne doit avoir lieu');
    assert.deepEqual(record.state.discardPile, []);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'], '3': ['c3'] });
    assert.deepEqual(record.state.plays, []);
  });

  it('valide le cardId avec le role persiste de la main et non les droits actuels', async () => {
    // Main héritée d'une période où l'utilisateur était MJ (rôle persisté 'mj').
    // Aujourd'hui simple joueur avec playersHandEnabled=false : le cardId reste
    // validé selon le rôle persisté (mjHandEnabled=true), pas selon ses droits actuels.
    seedRecord({
      settings: makeSettings({ playersHandEnabled: false, mjHandEnabled: true }),
      state: makeCardGameState({
        cards: [
          { id: 'c1', label: 'Carte 1', imageUrl: null },
          { id: 'c4', label: 'Carte 4', imageUrl: null },
        ],
        drawPile: ['c4'],
        hands: { '2': ['c1'] },
        handRoles: { '2': 'mj' },
      }),
    });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1' });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, {});
    assert.deepEqual(record.state.discardPile, ['c1']);
    assert.deepEqual(record.state.drawPile, ['c4'], 'pas de pioche immediate : le cardId a ete respecte');
    assert.equal(record.state.plays[0].cardId, 'c1');
  });

  it('fail closed : refuse un cardId sur une main sans role connu', async () => {
    seedRecord({
      settings: makeSettings({ playersHandEnabled: true }),
      state: makeCardGameState({
        drawPile: ['c4'],
        hands: { '2': ['c1'] },
        handRoles: {},
      }),
    });

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1' }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.match((error as Error).message, /rôle.*inconnu/i);
        return true;
      }
    );

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1'] }, 'etat inchange');
    assert.deepEqual(record.state.discardPile, []);
    assert.deepEqual(record.state.plays, []);
  });

  it('exige un cardId pour viser la main d un autre membre', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true, mjHandEnabled: true }) });

    await assert.rejects(
      () =>
        useCase.execute({
          campaignId: CAMPAIGN_ID,
          userId: MJ_ID,
          targetUserId: OTHER_PLAYER_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.match((error as Error).message, /carte à jouer est requise/);
        return true;
      }
    );
  });

  it('refuse à un non-MJ de viser la main d un autre membre', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    await assert.rejects(
      () =>
        useCase.execute({
          campaignId: CAMPAIGN_ID,
          userId: PLAYER_ID,
          cardId: 'c3',
          targetUserId: OTHER_PLAYER_ID,
        }),
      ForbiddenError
    );
  });

  it('le MJ peut jouer une carte dans la main d un autre membre', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true, mjHandEnabled: true }) });

    const result = await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      cardId: 'c3',
      targetUserId: OTHER_PLAYER_ID,
      topicId: 100,
    });

    assert.deepEqual(result.card, { id: 'c3', label: 'Carte 3', imageUrl: null });
    assert.ok(result.post);
    assert.match(result.post.content, /mj/);
    assert.match(result.post.content, /de la main de/);
    assert.match(result.post.content, /bob/);
    assert.match(result.post.content, /Carte 3/);

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'] }, 'la carte quitte la main de la cible');
    assert.deepEqual(record.state.discardPile, ['c3']);
    assert.deepEqual(record.state.plays, [
      {
        id: 1,
        userId: OTHER_PLAYER_ID,
        username: 'bob',
        cardId: 'c3',
        createdAt: FIXED_NOW,
        topicId: 100,
        postId: 1,
      },
    ]);
  });

  it('le MJ ne peut pas viser un non-membre ni une main désactivée', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false, mjHandEnabled: true }) });

    await assert.rejects(
      () =>
        useCase.execute({
          campaignId: CAMPAIGN_ID,
          userId: MJ_ID,
          cardId: 'c3',
          targetUserId: 99,
        }),
      ValidationError
    );

    await assert.rejects(
      () =>
        useCase.execute({
          campaignId: CAMPAIGN_ID,
          userId: MJ_ID,
          cardId: 'c3',
          targetUserId: OTHER_PLAYER_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.match((error as Error).message, /main.*pas activée/i);
        return true;
      }
    );
  });

  it('sans main activée, tire et joue immédiatement la carte du dessus', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false }) });

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID });

    assert.deepEqual(result.card, { id: 'c4', label: 'Carte 4', imageUrl: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.drawPile, []);
    assert.deepEqual(record.state.discardPile, ['c4']);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'], '3': ['c3'] }, 'les mains existantes sont préservées');
    assert.equal(record.state.plays[0].cardId, 'c4');
    assert.equal(record.state.plays[0].userId, PLAYER_ID);
  });

  it('sans main activée et pioche vide, leve EmptyDeckError', async () => {
    seedRecord({
      settings: makeSettings({ playersHandEnabled: false }),
      state: makeCardGameState({ drawPile: [], discardPile: ['c1'] }),
    });

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      EmptyDeckError
    );
  });

  it('avec topicId, crée le post et lie l historique au topic et au post', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    const result = await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      cardId: 'c2',
      topicId: 100,
    });

    assert.ok(result.post);
    assert.match(result.post.content, /a joué la carte/);
    assert.match(result.post.content, /Carte 2/);
    assert.ok(forum.calls.includes('updateTopicLastPost:100:1'));
    assert.ok(forum.calls.includes(`markTopicAsRead:100:${PLAYER_ID}:1`));
    assert.ok(!forum.calls.includes('deleteDraft'));

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.equal(record.state.plays[0].topicId, 100);
    assert.equal(record.state.plays[0].postId, 1);

    const event = eventBus.published[0];
    assert.equal(event.name, 'PostCreated');
    if (event.name === 'PostCreated') {
      assert.equal(event.campagneId, CAMPAIGN_ID);
      assert.equal(event.userId, PLAYER_ID);
      assert.equal(event.postId, 1);
      assert.equal(event.topicId, 100);
    }
  });

  it('targetUserId égal à l appelant joue depuis sa propre main', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });

    const result = await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      cardId: 'c1',
      targetUserId: PLAYER_ID,
    });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c2'], '3': ['c3'] });
    assert.equal(record.state.plays[0].userId, PLAYER_ID);
  });

  it('un MJ assistant avec le flag actif peut jouer dans la main d un membre', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true, mjHandEnabled: false }) });
    // Campagne dont le propriétaire est 42 : MJ_ID n'y est que MJ assistant.
    const assistantUseCase = buildUseCase({
      campaign: { mjId: 42, assistantIds: [MJ_ID], participantIds: [PLAYER_ID, OTHER_PLAYER_ID] },
      assistantMjEnabled: true,
    });

    const result = await assistantUseCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      cardId: 'c3',
      targetUserId: OTHER_PLAYER_ID,
    });

    assert.deepEqual(result.card, { id: 'c3', label: 'Carte 3', imageUrl: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'] });
    assert.equal(record.state.plays[0].userId, OTHER_PLAYER_ID);
  });

  it('regression conflit+topic : un conflit au premier CAS ne cree ni post ni evenement', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });
    const originalUpdate = cardGameRepo.update.bind(cardGameRepo);
    cardGameRepo.update = async (id, data, expectedVersion) => {
      // Modification concurrente entre la lecture et le premier CAS
      cardGameRepo.records[0].version += 1;
      return originalUpdate(id, data, expectedVersion);
    };

    await assert.rejects(
      () =>
        useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1', topicId: 100 }),
      CardGameConflictError
    );

    assert.equal(forum.posts.length, 0, 'aucun post ne doit etre cree');
    assert.equal(forum.calls.includes('createPost'), false);
    assert.equal(eventBus.published.length, 0, 'aucun evenement ne doit etre publie');
  });

  it('liaison du postId en second CAS best-effort : un conflit y est avale sans faire echouer l action', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true }) });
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

    const result = await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      cardId: 'c1',
      topicId: 100,
    });

    assert.ok(result.post, 'le post est cree malgre le conflit de liaison');
    assert.equal(eventBus.published.length, 1);
    assert.equal(eventBus.published[0].name, 'PostCreated');

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.discardPile, ['c1'], 'action persistee');
    assert.equal(record.state.plays.length, 1);
    assert.equal(record.state.plays[0].topicId, 100);
    assert.equal(record.state.plays[0].postId, null, 'la liaison postId est perdue mais ne fait pas echouer l action');
  });
});
