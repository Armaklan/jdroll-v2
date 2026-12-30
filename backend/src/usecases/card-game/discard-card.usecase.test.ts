import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DiscardCardUseCase } from './discard-card.usecase.js';
import {
  CardGameNotFoundError,
  CardNotInHandError,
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
  makeCampaignRepo,
  makePermissionService,
} from '../../../test/helpers/card-game-fakes.js';

describe('DiscardCardUseCase', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let useCase: DiscardCardUseCase;

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
    const campaignRepo = makeCampaignRepo();
    useCase = new DiscardCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo)
    );
  });

  function seedRecord(overrides: Parameters<typeof makeCardGameRecord>[0] = {}) {
    cardGameRepo.records.push(
      makeCardGameRecord({
        state: makeCardGameState({
          drawPile: ['c3'],
          hands: { '2': ['c1', 'c2'], '3': ['c1'] },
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

  it('défausse une carte de sa main sans créer d historique ni de post', async () => {
    seedRecord();

    const result = await useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c1' });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    assert.equal(result.post, null);

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c2'], '3': ['c1'] });
    assert.deepEqual(record.state.discardPile, ['c1']);
    assert.deepEqual(record.state.drawPile, ['c3'], 'la pioche n est pas touchée');
    assert.deepEqual(record.state.plays, [], 'défausser ne crée pas d entrée d historique');
  });

  it('leve CardNotInHandError si la carte n est pas dans la main', async () => {
    seedRecord();
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: PLAYER_ID, cardId: 'c3' }),
      CardNotInHandError
    );
    await assert.rejects(
      () => useCase.execute({ campaignId: CAMPAIGN_ID, userId: 99, cardId: 'c1' }),
      ForbiddenError
    );
  });

  it('supprime l entrée de main lorsqu elle devient vide', async () => {
    seedRecord();
    await useCase.execute({ campaignId: CAMPAIGN_ID, userId: OTHER_PLAYER_ID, cardId: 'c1' });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'] });
  });

  it('refuse à un non-MJ de défausser dans la main d un autre membre', async () => {
    seedRecord();
    await assert.rejects(
      () =>
        useCase.execute({
          campaignId: CAMPAIGN_ID,
          userId: PLAYER_ID,
          cardId: 'c1',
          targetUserId: OTHER_PLAYER_ID,
        }),
      ForbiddenError
    );
  });

  it('le MJ peut défausser une carte dans la main d un autre membre', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: true, mjHandEnabled: true }) });
    const campaignRepo = makeCampaignRepo();
    const mjUseCase = new DiscardCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo)
    );

    const result = await mjUseCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      cardId: 'c1',
      targetUserId: OTHER_PLAYER_ID,
    });

    assert.deepEqual(result.card, { id: 'c1', label: 'Carte 1', imageUrl: null });
    assert.equal(result.post, null);
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'] }, 'la carte quitte la main de la cible');
    assert.deepEqual(record.state.discardPile, ['c1']);
    assert.deepEqual(record.state.plays, []);
  });

  it('targetUserId égal à l appelant défausse depuis sa propre main', async () => {
    seedRecord();
    const result = await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      cardId: 'c2',
      targetUserId: PLAYER_ID,
    });
    assert.deepEqual(result.card, { id: 'c2', label: 'Carte 2', imageUrl: null });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.hands, { '2': ['c1'], '3': ['c1'] });
  });

  it('refuse de défausser dans une main desactivee selon son role persiste', async () => {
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
    assert.deepEqual(record.state.hands, { '2': ['c1', 'c2'], '3': ['c1'] }, 'etat inchange');
    assert.deepEqual(record.state.discardPile, []);
  });

  it('fail closed : refuse de défausser dans une main sans role connu', async () => {
    seedRecord({
      state: makeCardGameState({
        drawPile: ['c3'],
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
  });

  it('le MJ ne peut pas défausser dans une main cible desactivee', async () => {
    seedRecord({ settings: makeSettings({ playersHandEnabled: false, mjHandEnabled: true }) });
    const campaignRepo = makeCampaignRepo();
    const mjUseCase = new DiscardCardUseCase(
      cardGameRepo,
      campaignRepo,
      makePermissionService(campaignRepo)
    );

    await assert.rejects(
      () =>
        mjUseCase.execute({
          campaignId: CAMPAIGN_ID,
          userId: MJ_ID,
          cardId: 'c1',
          targetUserId: OTHER_PLAYER_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.match((error as Error).message, /main.*pas activée/i);
        return true;
      }
    );
  });
});
