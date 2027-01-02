import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigureCardGameUseCase } from './configure-card-game.usecase.js';
import { CardGameConflictError, ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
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
  makeCampaignRepo,
} from '../../../test/helpers/card-game-fakes.js';

const zeroRng = () => 0;

function deckInput(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Deck test',
    deckType: '32',
    handEnabled: true,
    playersHandPublic: false,
    mjHandPublic: false,
    isPrivate: false,
    allowedUserIds: [],
    discardEnabled: true,
    ...overrides,
  };
}

describe('ConfigureCardGameUseCase — decks multiples', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let useCase: ConfigureCardGameUseCase;

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
    useCase = new ConfigureCardGameUseCase(
      cardGameRepo,
      makeCampaignRepo(),
      zeroRng
    );
  });

  function execute(decks: Array<Record<string, unknown>>) {
    return useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      userProfil: 0,
      decks,
    } as any);
  }

  it('crée plusieurs decks indépendants, y compris deux decks du même type', async () => {
    await execute([
      deckInput({ deckType: '32', handEnabled: true }),
      deckInput({ deckType: '32', handEnabled: false, discardEnabled: false }),
      deckInput({ deckType: '54', handEnabled: false }),
    ]);

    assert.equal(cardGameRepo.records.length, 3);
    assert.deepEqual(cardGameRepo.records.map((record) => record.deckType), ['32', '32', '54']);
    assert.equal(cardGameRepo.records[0].settings.handEnabled, true);
    assert.equal(cardGameRepo.records[0].settings.discardEnabled, true);
    assert.equal(cardGameRepo.records[1].settings.handEnabled, false);
    assert.equal(cardGameRepo.records[1].settings.discardEnabled, false);
    assert.equal(cardGameRepo.records[0].state.drawPile.length, 32);
    assert.equal(cardGameRepo.records[1].state.drawPile.length, 32);
    assert.equal(cardGameRepo.records[2].state.drawPile.length, 54);
    assert.notEqual(cardGameRepo.records[0].id, cardGameRepo.records[1].id);
  });

  it('applique discardEnabled=true par défaut et valide les joueurs autorisés', async () => {
    await execute([
      deckInput({
        isPrivate: true,
        allowedUserIds: [PLAYER_ID],
        discardEnabled: undefined,
      }),
    ]);

    assert.equal(cardGameRepo.records[0].settings.discardEnabled, true);
    assert.equal(cardGameRepo.records[0].settings.isPrivate, true);
    assert.deepEqual(cardGameRepo.records[0].settings.allowedUserIds, [PLAYER_ID]);

    await assert.rejects(
      () => execute([deckInput({ isPrivate: true, allowedUserIds: [999] })]),
      ValidationError
    );
  });

  it('modifie un seul deck, préserve les autres et supprime seulement les decks omis', async () => {
    const firstState = makeCardGameState({ drawPile: ['c2'], hands: { '2': ['c1'] } });
    cardGameRepo.records.push(
      makeCardGameRecord({ id: 1, deckType: '32', state: firstState, version: 4 }),
      makeCardGameRecord({ id: 2, deckType: '54', state: makeCardGameState(), version: 7 }),
      makeCardGameRecord({ id: 3, deckType: 'tarot', state: makeCardGameState(), version: 2 })
    );

    await execute([
      deckInput({ id: 1, deckType: '32', handEnabled: false }),
      deckInput({ id: 2, deckType: '54', handEnabled: true, playersHandPublic: true }),
    ]);

    assert.deepEqual(cardGameRepo.records.map((record) => record.id), [1, 2]);
    assert.deepEqual(cardGameRepo.records[0].state, firstState);
    assert.equal(cardGameRepo.records[0].settings.handEnabled, false);
    assert.equal(cardGameRepo.records[0].version, 5);
    assert.equal(cardGameRepo.records[1].settings.playersHandPublic, true);
    assert.equal(cardGameRepo.records[1].version, 8);
  });

  it('refuse un identifiant de deck étranger ou dupliqué sans modifier la configuration', async () => {
    cardGameRepo.records.push(makeCardGameRecord({ id: 1 }));

    await assert.rejects(
      () => execute([deckInput({ id: 999 })]),
      ValidationError
    );
    await assert.rejects(
      () => execute([deckInput({ id: 1 }), deckInput({ id: 1 })]),
      ValidationError
    );
    assert.equal(cardGameRepo.records.length, 1);
    assert.equal(cardGameRepo.records[0].version, 1);
  });

  it('recycle et mélange une défausse existante lorsqu’on désactive la défausse', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ discardEnabled: true } as any),
        state: makeCardGameState({
          drawPile: ['c3'],
          discardPile: ['c1', 'c2'],
        }),
      })
    );

    await execute([deckInput({ id: 1, discardEnabled: false })]);

    const record = cardGameRepo.records[0];
    assert.deepEqual(record.state.discardPile, []);
    assert.deepEqual(
      [...record.state.drawPile].sort(),
      ['c1', 'c2', 'c3'],
      'aucune carte ne doit être perdue'
    );
    assert.notDeepEqual(
      record.state.drawPile,
      ['c3', 'c1', 'c2'],
      'la pioche recyclée doit être mélangée avec le RNG injecté'
    );
  });

  it('préserve la confidentialité lors d’un PUT legacy tout en restaurant les flags de main demandés', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({
          handEnabled: true,
          isPrivate: true,
          allowedUserIds: [PLAYER_ID],
          discardEnabled: false,
        } as any),
      })
    );

    await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      userProfil: 0,
      deckType: '32',
      playersHandEnabled: false,
      playersHandPublic: true,
      mjHandEnabled: false,
      mjHandPublic: true,
    });

    const settings = cardGameRepo.records[0].settings;
    assert.equal(settings.handEnabled, undefined, 'le contrat legacy repasse en mode MJ/joueurs séparé');
    assert.equal(settings.playersHandEnabled, false);
    assert.equal(settings.mjHandEnabled, false);
    assert.equal(settings.isPrivate, true);
    assert.deepEqual(settings.allowedUserIds, [PLAYER_ID]);
    assert.equal(settings.discardEnabled, false);
    assert.equal(settings.playersHandPublic, true);
    assert.equal(settings.mjHandPublic, true);
  });

  it('laisse aussi les flags legacy réactiver les mains quand handEnabled était faux', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({
          playersHandEnabled: false,
          mjHandEnabled: false,
          handEnabled: false,
          isPrivate: true,
          allowedUserIds: [PLAYER_ID],
          discardEnabled: false,
        } as any),
      })
    );

    await useCase.execute({
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      userProfil: 0,
      deckType: '32',
      playersHandEnabled: true,
      playersHandPublic: false,
      mjHandEnabled: true,
      mjHandPublic: false,
    });

    const settings = cardGameRepo.records[0].settings;
    assert.equal(settings.handEnabled, undefined);
    assert.equal(settings.playersHandEnabled, true);
    assert.equal(settings.mjHandEnabled, true);
    assert.equal(settings.isPrivate, true);
    assert.equal(settings.discardEnabled, false);
  });

  it('utilise le même instantané pour le contrôle ACL admin et l’écriture', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ isPrivate: false } as any),
        version: 1,
      })
    );
    const campaignRepo = makeCampaignRepo();
    const originalFind = cardGameRepo.findAllByCampaignId.bind(cardGameRepo);
    const originalParticipants = campaignRepo.findCampaignParticipants.bind(campaignRepo);
    let findCalls = 0;
    let mutated = false;
    const mutateToPrivate = () => {
      if (mutated) return;
      mutated = true;
      const record = cardGameRepo.records[0];
      record.settings = { ...record.settings, isPrivate: true, allowedUserIds: [PLAYER_ID] };
      record.version += 1;
    };
    cardGameRepo.findAllByCampaignId = async (campaignId: number) => {
      findCalls += 1;
      // Anciennement : la seconde lecture voyait la version privée puis l'admin
      // réussissait à la rendre publique avec cette nouvelle version.
      if (findCalls > 1) mutateToPrivate();
      return originalFind(campaignId);
    };
    campaignRepo.findCampaignParticipants = async (campaignId: number) => {
      // Avec un instantané unique, la concurrence survient avant le CAS.
      mutateToPrivate();
      return originalParticipants(campaignId);
    };
    const concurrentUseCase = new ConfigureCardGameUseCase(cardGameRepo, campaignRepo, zeroRng);

    await assert.rejects(
      () => concurrentUseCase.execute({
        campaignId: CAMPAIGN_ID,
        userId: 99,
        userProfil: 2,
        decks: [deckInput({ id: 1, isPrivate: false })],
      } as any),
      CardGameConflictError
    );
    assert.equal(findCalls, 1, 'le contrôle et les écritures doivent partager le même instantané');
    assert.equal(cardGameRepo.records[0].settings.isPrivate, true);
  });

  it('refuse à un administrateur hors ACL de configurer des decks privés', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ isPrivate: true, allowedUserIds: [PLAYER_ID] } as any),
      })
    );

    await assert.rejects(
      () => useCase.execute({
        campaignId: CAMPAIGN_ID,
        userId: 99,
        userProfil: 2,
        decks: [deckInput({ id: 1 })],
      } as any),
      ForbiddenError
    );
    assert.equal(cardGameRepo.records[0].version, 1);
    assert.equal(cardGameRepo.records[0].settings.isPrivate, true);
  });

  it('enregistre les noms et renomme un deck sans réinitialiser son état', async () => {
    await execute([
      deckInput({ name: 'Réserve MJ' }),
      deckInput({ name: 'Réserve joueurs', deckType: '54' }),
    ]);

    assert.deepEqual(cardGameRepo.records.map((record) => record.name), ['Réserve MJ', 'Réserve joueurs']);
    const firstId = cardGameRepo.records[0].id;
    const secondId = cardGameRepo.records[1].id;
    const initialState = cardGameRepo.records[0].state;

    await execute([
      deckInput({ id: firstId, name: 'Réserve principale' }),
      deckInput({ id: secondId, name: 'Réserve joueurs', deckType: '54' }),
    ]);

    assert.equal(cardGameRepo.records[0].name, 'Réserve principale');
    assert.deepEqual(cardGameRepo.records[0].state, initialState);
    assert.equal(cardGameRepo.records[1].name, 'Réserve joueurs');
  });

  it('valide les noms vides et de plus de 80 caractères avant toute écriture', async () => {
    await assert.rejects(() => execute([deckInput({ name: '   ' })]), ValidationError);
    await assert.rejects(() => execute([deckInput({ name: 'x'.repeat(81) })]), ValidationError);
    assert.equal(cardGameRepo.records.length, 0);
  });
});
