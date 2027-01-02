import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DrawCardUseCase } from './draw-card.usecase.js';
import { PlayCardUseCase } from './play-card.usecase.js';
import { DiscardCardUseCase } from './discard-card.usecase.js';
import { ShuffleDiscardUseCase } from './shuffle-discard.usecase.js';
import { ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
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
const zeroRng = () => 0;
const USERS = [
  { id: MJ_ID, username: 'mj' },
  { id: PLAYER_ID, username: 'alice' },
  { id: OTHER_PLAYER_ID, username: 'bob' },
];

describe('Actions sur plusieurs decks', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let campaignRepo: ReturnType<typeof makeCampaignRepo>;
  let forum: FakeForumRepository;
  let eventBus: FakeEventBus;

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
    campaignRepo = makeCampaignRepo();
    forum = new FakeForumRepository();
    eventBus = new FakeEventBus();
  });

  function makeDrawUseCase() {
    return new DrawCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo),
      forum.asRepository(),
      makeUserRepo(USERS),
      eventBus,
      () => FIXED_NOW,
      zeroRng
    );
  }

  function makePlayUseCase() {
    return new PlayCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo),
      forum.asRepository(),
      makeUserRepo(USERS),
      eventBus,
      () => FIXED_NOW,
      zeroRng
    );
  }

  function makeDiscardUseCase() {
    return new DiscardCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo),
      zeroRng
    );
  }

  it('pioche dans le deckId demandé sans modifier les autres decks', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        state: makeCardGameState({ drawPile: ['c1', 'c2', 'c3'] }),
      }),
      makeCardGameRecord({
        id: 2,
        settings: makeSettings({ handEnabled: true } as any),
        state: makeCardGameState({ drawPile: ['c3', 'c2', 'c1'] }),
      })
    );

    await makeDrawUseCase().execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      deckId: 2,
    } as any);

    assert.equal(cardGameRepo.records[0].version, 1);
    assert.deepEqual(cardGameRepo.records[0].state.drawPile, ['c1', 'c2', 'c3']);
    assert.equal(cardGameRepo.records[1].version, 2);
    assert.deepEqual(cardGameRepo.records[1].state.drawPile, ['c2', 'c1']);
    assert.deepEqual(cardGameRepo.records[1].state.hands, { '2': ['c3'] });
  });

  it('applique indépendamment le réglage de main à un deck avec main et à son voisin sans main', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ handEnabled: true, discardEnabled: true } as any),
        state: makeCardGameState({ drawPile: ['c1', 'c2'] }),
      }),
      makeCardGameRecord({
        id: 2,
        settings: makeSettings({
          playersHandEnabled: false,
          mjHandEnabled: false,
          handEnabled: false,
          discardEnabled: true,
        } as any),
        state: makeCardGameState({ drawPile: ['c3', 'c2'] }),
      })
    );
    const useCase = makeDrawUseCase();

    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, deckId: 1 } as any);
    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, deckId: 2 } as any);

    assert.deepEqual(cardGameRepo.records[0].state.hands, { '2': ['c1'] });
    assert.deepEqual(cardGameRepo.records[0].state.plays, []);
    assert.deepEqual(cardGameRepo.records[1].state.hands, {});
    assert.deepEqual(cardGameRepo.records[1].state.discardPile, ['c3']);
    assert.equal(cardGameRepo.records[1].state.plays.length, 1);
    assert.equal(cardGameRepo.records[1].state.plays[0].cardId, 'c3');
  });

  it('exige deckId lorsque plusieurs decks sont accessibles', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({ id: 1 }),
      makeCardGameRecord({ id: 2 })
    );

    await assert.rejects(
      () => makeDrawUseCase().execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID } as any),
      ValidationError
    );
    assert.ok(cardGameRepo.records.every((record) => record.version === 1));
  });

  it('interdit un deck privé aux non-autorisés mais le laisse accessible aux joueurs choisis', async () => {
    const privateSettings = makeSettings({
      handEnabled: true,
      isPrivate: true,
      allowedUserIds: [PLAYER_ID],
    } as any);
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: privateSettings,
        state: makeCardGameState({
          drawPile: ['c3'],
          hands: { '2': ['c1'], '3': ['c2'] },
          handRoles: { '2': 'player', '3': 'player' },
        }),
      })
    );

    await assert.rejects(
      () => makeDiscardUseCase().execute({
        campaignId: CAMPAIGN_ID,
        userId: OTHER_PLAYER_ID,
        deckId: 1,
        cardId: 'c2',
      } as any),
      ForbiddenError
    );
    assert.equal(cardGameRepo.records[0].version, 1);

    await makeDiscardUseCase().execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      deckId: 1,
      cardId: 'c1',
    } as any);
    assert.equal(cardGameRepo.records[0].version, 2);
    assert.deepEqual(cardGameRepo.records[0].state.hands, { '3': ['c2'] });
  });

  it('sans défausse, défausser retire la main, replace la carte et mélange la pioche', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ handEnabled: true, discardEnabled: false } as any),
        state: makeCardGameState({
          drawPile: ['c3'],
          hands: { '2': ['c1'] },
          handRoles: { '2': 'player' },
        }),
      })
    );

    await makeDiscardUseCase().execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      deckId: 1,
      cardId: 'c1',
    } as any);

    const state = cardGameRepo.records[0].state;
    assert.deepEqual(state.hands, {});
    assert.deepEqual(state.discardPile, []);
    assert.deepEqual(state.drawPile, ['c1', 'c3'], 'RNG=0 échange les deux cartes au lieu de simplement empiler');
  });

  it('sans défausse, une pioche avec jeu immédiat retourne aussi la carte et mélange', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({
          playersHandEnabled: false,
          mjHandEnabled: false,
          handEnabled: false,
          discardEnabled: false,
        } as any),
        state: makeCardGameState({ drawPile: ['c1', 'c2'] }),
      })
    );

    await makeDrawUseCase().execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      deckId: 1,
    } as any);

    const state = cardGameRepo.records[0].state;
    assert.deepEqual(state.discardPile, []);
    assert.deepEqual(state.drawPile, ['c1', 'c2']);
    assert.equal(state.plays.length, 1);
    assert.equal(state.plays[0].cardId, 'c1');
  });

  it('sans défausse, jouer une carte de sa main la recycle sans toucher aux autres decks', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ handEnabled: true, discardEnabled: false } as any),
        state: makeCardGameState({
          drawPile: ['c3'],
          hands: { '2': ['c1'] },
          handRoles: { '2': 'player' },
        }),
      }),
      makeCardGameRecord({ id: 2, state: makeCardGameState({ drawPile: ['c2'] }) })
    );

    await makePlayUseCase().execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      deckId: 1,
      cardId: 'c1',
    } as any);

    assert.deepEqual(cardGameRepo.records[0].state.drawPile, ['c1', 'c3']);
    assert.deepEqual(cardGameRepo.records[0].state.discardPile, []);
    assert.equal(cardGameRepo.records[0].state.plays.length, 1);
    assert.equal(cardGameRepo.records[1].version, 1);
    assert.deepEqual(cardGameRepo.records[1].state.drawPile, ['c2']);
  });

  it('publie un post classique pour un deck privé autorisé mais refuse les non-autorisés', async () => {
    forum.topics.push(makeTopic({ id: 100 }));
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        name: 'Réserve secrète',
        settings: makeSettings({
          playersHandEnabled: false,
          mjHandEnabled: false,
          handEnabled: false,
          isPrivate: true,
          allowedUserIds: [PLAYER_ID],
        } as any),
      })
    );

    await assert.rejects(
      () => makeDrawUseCase().execute({
        campaignId: CAMPAIGN_ID,
        userId: OTHER_PLAYER_ID,
        deckId: 1,
        topicId: 100,
      } as any),
      ForbiddenError
    );
    assert.equal(cardGameRepo.records[0].version, 1);
    assert.equal(forum.posts.length, 0);

    const result = await makeDrawUseCase().execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      deckId: 1,
      topicId: 100,
    } as any);

    assert.ok(result.post);
    assert.match(result.post.content, /Deck - Réserve secrète/);
    assert.match(result.post.content, /Carte 1/);
    assert.equal(cardGameRepo.records[0].version, 3, 'action puis liaison du postId dans l’historique');
    assert.equal(forum.posts.length, 1);
    assert.equal(eventBus.published.length, 1);
  });

  it('refuse de mélanger la défausse lorsque le deck n’en a pas', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ discardEnabled: false } as any),
        state: makeCardGameState({ drawPile: ['c1'], discardPile: [] }),
      })
    );
    const useCase = new ShuffleDiscardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo),
      zeroRng
    );

    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID, deckId: 1 } as any),
      ValidationError
    );
    assert.equal(cardGameRepo.records[0].version, 1);
    assert.deepEqual(cardGameRepo.records[0].state.drawPile, ['c1']);
  });
});
