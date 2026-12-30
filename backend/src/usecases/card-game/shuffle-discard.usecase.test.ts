import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ShuffleDiscardUseCase } from './shuffle-discard.usecase.js';
import {
  CardGameNotFoundError,
  ForbiddenError,
} from '../../errors/domain.errors.js';
import {
  InMemoryCardGameRepository,
  makeCardGameRecord,
  makeCardGameState,
} from '../../../test/helpers/in-memory-card-game.repository.js';
import {
  CAMPAIGN_ID,
  MJ_ID,
  PLAYER_ID,
  makeCampaignRepo,
  makePermissionService,
} from '../../../test/helpers/card-game-fakes.js';

describe('ShuffleDiscardUseCase', () => {
  let cardGameRepo: InMemoryCardGameRepository;

  function buildUseCase(rng: () => number, options: {
    campaign?: Parameters<typeof makeCampaignRepo>[0];
    assistantMjEnabled?: boolean;
  } = {}): ShuffleDiscardUseCase {
    const campaignRepo = makeCampaignRepo(options.campaign);
    return new ShuffleDiscardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo, { assistantMjEnabled: options.assistantMjEnabled }),
      rng
    );
  }

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
  });

  function seedRecord(overrides: Parameters<typeof makeCardGameRecord>[0] = {}) {
    cardGameRepo.records.push(
      makeCardGameRecord({
        state: makeCardGameState({
          drawPile: ['c1', 'c2'],
          discardPile: ['c3'],
          hands: { '2': ['c1'] },
          plays: [
            {
              id: 1,
              userId: PLAYER_ID,
              username: 'alice',
              cardId: 'c3',
              createdAt: '2026-01-01T10:00:00.000Z',
              topicId: 100,
              postId: 50,
            },
          ],
          nextPlayId: 2,
        }),
        ...overrides,
      })
    );
  }

  it("refuse un jeu non configuré", async () => {
    const useCase = buildUseCase(() => 0.5);
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID }),
      CardGameNotFoundError
    );
  });

  it('est réservé au MJ (propriétaire ou assistant avec flag actif)', async () => {
    seedRecord();
    const useCase = buildUseCase(() => 0.5);
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ForbiddenError
    );

    // MJ assistant sans le flag : refusé
    const assistantWithoutFlag = buildUseCase(() => 0.5, {
      campaign: { mjId: 42, assistantIds: [PLAYER_ID] },
      assistantMjEnabled: false,
    });
    await assert.rejects(
      () => assistantWithoutFlag.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ForbiddenError
    );

    // MJ assistant avec le flag : autorisé
    const assistantWithFlag = buildUseCase(() => 0.999999, {
      campaign: { mjId: 42, assistantIds: [PLAYER_ID] },
      assistantMjEnabled: true,
    });
    const result = await assistantWithFlag.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID });
    assert.deepEqual(result, { card: null, post: null });
  });

  it('replace toutes les cartes de la défausse dans la pioche et les mélange', async () => {
    seedRecord();
    // RNG proche de 1 : mélange identité, on vérifie l'ordre de concatenation
    const useCase = buildUseCase(() => 0.999999);

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID });

    assert.deepEqual(result, { card: null, post: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.drawPile, ['c1', 'c2', 'c3']);
    assert.deepEqual(record.state.discardPile, []);
  });

  it('mélange effectivement avec le RNG fourni', async () => {
    seedRecord();
    // Fisher-Yates avec j = 0 : [c1, c2, c3] -> [c2, c3, c1]
    const useCase = buildUseCase(() => 0);

    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID });

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.drawPile, ['c2', 'c3', 'c1']);
    assert.deepEqual(record.state.discardPile, []);
  });

  it('ne efface pas l historique des cartes jouées ni les mains', async () => {
    seedRecord();
    const useCase = buildUseCase(() => 0.5);

    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID });

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.equal(record.state.plays.length, 1);
    assert.deepEqual(record.state.plays[0], {
      id: 1,
      userId: PLAYER_ID,
      username: 'alice',
      cardId: 'c3',
      createdAt: '2026-01-01T10:00:00.000Z',
      topicId: 100,
      postId: 50,
    });
    assert.equal(record.state.nextPlayId, 2);
    assert.deepEqual(record.state.hands, { '2': ['c1'] });
  });

  it('fonctionne aussi avec une défausse vide (simple mélange de la pioche)', async () => {
    seedRecord({
      state: makeCardGameState({ drawPile: ['c1', 'c2'], discardPile: [] }),
    });
    const useCase = buildUseCase(() => 0.999999);

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: MJ_ID });

    assert.deepEqual(result, { card: null, post: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.drawPile, ['c1', 'c2']);
    assert.deepEqual(record.state.discardPile, []);
  });
});
