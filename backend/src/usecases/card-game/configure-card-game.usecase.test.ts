import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigureCardGameUseCase } from './configure-card-game.usecase.js';
import {
  CampaignNotFoundError,
  CardGameConflictError,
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
  makeCampaignRepo,
} from '../../../test/helpers/card-game-fakes.js';
import type { CardGameState } from '../../types/card-game.js';

const identityRng = () => 0.999999;

function makeDto(overrides: Record<string, unknown> = {}) {
  return {
    campaignId: CAMPAIGN_ID,
    userId: MJ_ID,
    userProfil: 0,
    deckType: '32' as const,
    playersHandEnabled: true,
    playersHandPublic: false,
    mjHandEnabled: true,
    mjHandPublic: false,
    ...overrides,
  };
}

describe('ConfigureCardGameUseCase', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let useCase: ConfigureCardGameUseCase;

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
    useCase = new ConfigureCardGameUseCase(
      cardGameRepo,
      makeCampaignRepo({ assistantIds: [PLAYER_ID] }),
      identityRng
    );
  });

  it("leve CampaignNotFoundError si la campagne n'existe pas", async () => {
    const orphanUseCase = new ConfigureCardGameUseCase(
      cardGameRepo,
      makeCampaignRepo({ id: 999 }),
      identityRng
    );
    await assert.rejects(() => orphanUseCase.execute(makeDto()), CampaignNotFoundError);
  });

  it('réserve la configuration au MJ propriétaire ou à un admin profil 2', async () => {
    await assert.rejects(
      () => useCase.execute(makeDto({ userId: PLAYER_ID })),
      ForbiddenError
    );
    // Un MJ assistant (même avec le flag assistant-mj actif) ne peut pas configurer :
    // l'administration de la campagne reste réservée au propriétaire.
    await assert.rejects(
      () => useCase.execute(makeDto({ userId: PLAYER_ID, userProfil: 0 })),
      ForbiddenError
    );

    const adminResult = await useCase.execute(makeDto({ userId: 99, userProfil: 2 }));
    assert.deepEqual(adminResult, { configured: true });
  });

  it('deckType null supprime l association au jeu', async () => {
    cardGameRepo.records.push(makeCardGameRecord());

    const result = await useCase.execute(makeDto({ deckType: null }));

    assert.deepEqual(result, { configured: false });
    assert.deepEqual(cardGameRepo.deletedCampaignIds, [CAMPAIGN_ID]);
    assert.equal(await cardGameRepo.findByCampaignId(CAMPAIGN_ID), null);
  });

  it('deckType null sans jeu existant ne crée rien et ne échoue pas', async () => {
    const result = await useCase.execute(makeDto({ deckType: null }));
    assert.deepEqual(result, { configured: false });
    assert.equal(cardGameRepo.records.length, 0);
  });

  it('crée un jeu 32 cartes avec réglages et état initial mélangé', async () => {
    const result = await useCase.execute(
      makeDto({ playersHandEnabled: true, playersHandPublic: true, mjHandEnabled: false, mjHandPublic: true })
    );

    assert.deepEqual(result, { configured: true });
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.equal(record.deckType, '32');
    assert.deepEqual(record.settings, {
      playersHandEnabled: true,
      playersHandPublic: true,
      mjHandEnabled: false,
      mjHandPublic: true,
    });
    assert.equal(record.version, 1);
    assert.equal(record.state.cards.length, 32);
    assert.equal(record.state.drawPile.length, 32);
    assert.deepEqual([...record.state.drawPile].sort(), record.state.cards.map((card) => card.id).sort());
    assert.deepEqual(record.state.discardPile, []);
    assert.deepEqual(record.state.hands, {});
    assert.deepEqual(record.state.plays, []);
    // RNG déterministe proche de 1 : mélange identité, la pioche suit l'ordre du deck
    assert.equal(record.state.drawPile[0], 'hearts-7');
  });

  it('changer de deck réinitialise la pioche, les mains, la défausse et l historique', async () => {
    const existingState: CardGameState = makeCardGameState({
      drawPile: ['c2'],
      discardPile: ['c3'],
      hands: { '2': ['c1'] },
      plays: [{ id: 1, userId: 2, username: 'alice', cardId: 'c1', createdAt: '2026-01-01T10:00:00.000Z', topicId: null, postId: null }],
      nextPlayId: 2,
    });
    cardGameRepo.records.push(makeCardGameRecord({ deckType: '32', state: existingState }));

    await useCase.execute(makeDto({ deckType: '54' }));

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.equal(record.deckType, '54');
    assert.equal(record.state.cards.length, 54);
    assert.equal(record.state.drawPile.length, 54);
    assert.deepEqual(record.state.discardPile, []);
    assert.deepEqual(record.state.hands, {});
    assert.deepEqual(record.state.plays, []);
    assert.equal(record.state.nextPlayId, 1);
  });

  it('changer uniquement les réglages préserve l état du jeu', async () => {
    const existingState: CardGameState = makeCardGameState({
      drawPile: ['c2', 'c3'],
      discardPile: ['c1'],
      hands: { '2': ['c1'] },
      plays: [{ id: 1, userId: 2, username: 'alice', cardId: 'c1', createdAt: '2026-01-01T10:00:00.000Z', topicId: 100, postId: 50 }],
      nextPlayId: 2,
    });
    cardGameRepo.records.push(makeCardGameRecord({ deckType: '32', state: existingState, version: 4 }));

    await useCase.execute(
      makeDto({ deckType: '32', playersHandEnabled: false, playersHandPublic: true, mjHandEnabled: true, mjHandPublic: true })
    );

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state, existingState, 'l état (pioche, mains, défausse, historique) est préservé');
    assert.deepEqual(record.settings, {
      playersHandEnabled: false,
      playersHandPublic: true,
      mjHandEnabled: true,
      mjHandPublic: true,
    });
    assert.equal(record.version, 5, 'la version optimiste est incrémentée');
  });

  it('crée un deck personnalisé valide avec libellé et image', async () => {
    await useCase.execute(
      makeDto({
        deckType: 'custom',
        customCards: [
          { label: 'Carte A', imageUrl: 'https://example.com/a.png' },
          { label: 'Carte B', imageUrl: 'https://example.com/b.png' },
        ],
      })
    );

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.equal(record.deckType, 'custom');
    assert.deepEqual(record.state.cards, [
      { id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' },
      { id: 'custom-2', label: 'Carte B', imageUrl: 'https://example.com/b.png' },
    ]);
    assert.equal(record.state.drawPile.length, 2);
  });

  it('valide les decks personnalisés : au moins 1 carte, 200 max, libellé et image requis', async () => {
    await assert.rejects(() => useCase.execute(makeDto({ deckType: 'custom' })), ValidationError);
    await assert.rejects(() => useCase.execute(makeDto({ deckType: 'custom', customCards: [] })), ValidationError);
    await assert.rejects(
      () =>
        useCase.execute(
          makeDto({
            deckType: 'custom',
            customCards: Array.from({ length: 201 }, (_, i) => ({ label: `C${i}`, imageUrl: `https://example.com/${i}.png` })),
          })
        ),
      ValidationError
    );
    await assert.rejects(
      () => useCase.execute(makeDto({ deckType: 'custom', customCards: [{ label: ' ', imageUrl: 'https://example.com/a.png' }] })),
      ValidationError
    );
    await assert.rejects(
      () => useCase.execute(makeDto({ deckType: 'custom', customCards: [{ label: 'Carte A', imageUrl: '' }] })),
      ValidationError
    );
    assert.equal(cardGameRepo.records.length, 0, 'aucun jeu créé en cas de validation en échec');
  });

  it("refuse les images custom qui ne sont ni une URL HTTP(S) valide ni un chemin /files/ sûr", async () => {
    await assert.rejects(
      () => useCase.execute(makeDto({ deckType: 'custom', customCards: [{ label: 'Carte A', imageUrl: 'x' }] })),
      ValidationError
    );
    await assert.rejects(
      () =>
        useCase.execute(
          makeDto({ deckType: 'custom', customCards: [{ label: 'Carte A', imageUrl: 'javascript:alert(1)' }] })
        ),
      ValidationError
    );
    await assert.rejects(
      () =>
        useCase.execute(
          makeDto({ deckType: 'custom', customCards: [{ label: 'Carte A', imageUrl: '/files/../secret.png' }] })
        ),
      ValidationError
    );
    assert.equal(cardGameRepo.records.length, 0);

    // URL relative d'upload valide acceptée
    await useCase.execute(
      makeDto({ deckType: 'custom', customCards: [{ label: 'Carte A', imageUrl: '/files/uploads/carte-a.png' }] })
    );
    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.equal(record.state.cards[0].imageUrl, '/files/uploads/carte-a.png');
  });

  it('modifier les cartes d un deck custom réinitialise l état', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        deckType: 'custom',
        state: makeCardGameState({
          cards: [{ id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' }],
          drawPile: [],
          discardPile: ['custom-1'],
          hands: { '2': ['custom-1'] },
        }),
      })
    );

    await useCase.execute(
      makeDto({
        deckType: 'custom',
        customCards: [{ label: 'Carte B', imageUrl: 'https://example.com/b.png' }],
      })
    );

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state.cards, [{ id: 'custom-1', label: 'Carte B', imageUrl: 'https://example.com/b.png' }]);
    assert.deepEqual(record.state.hands, {});
    assert.deepEqual(record.state.discardPile, []);
    assert.equal(record.state.drawPile.length, 1);
  });

  it('préserve l état d un deck custom quand customCards est omis ou inchangé', async () => {
    const existingState = makeCardGameState({
      cards: [{ id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' }],
      drawPile: ['custom-1'],
      hands: { '2': ['custom-1'] },
    });
    cardGameRepo.records.push(makeCardGameRecord({ deckType: 'custom', state: existingState }));

    await useCase.execute(makeDto({ deckType: 'custom', playersHandPublic: true }));

    const record = await cardGameRepo.findByCampaignId(CAMPAIGN_ID);
    assert.ok(record);
    assert.deepEqual(record.state, existingState);
    assert.equal(record.settings.playersHandPublic, true);
  });

  it('propage un conflit de version optimiste', async () => {
    cardGameRepo.records.push(makeCardGameRecord());
    const originalUpdate = cardGameRepo.update.bind(cardGameRepo);
    cardGameRepo.update = async (id, data, expectedVersion) => {
      // Simule une modification concurrente entre la lecture et l'écriture
      cardGameRepo.records[0].version += 1;
      return originalUpdate(id, data, expectedVersion);
    };

    await assert.rejects(() => useCase.execute(makeDto()), CardGameConflictError);
  });
});
