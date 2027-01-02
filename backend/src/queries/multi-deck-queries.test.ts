import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CardGameQueries } from './card-game.queries.js';
import {
  InMemoryCardGameRepository,
  makeCardGameRecord,
  makeCardGameState,
  makeSettings,
} from '../../test/helpers/in-memory-card-game.repository.js';
import {
  CAMPAIGN_ID,
  MJ_ID,
  PLAYER_ID,
  OTHER_PLAYER_ID,
  makeCampaignRepo,
  makePermissionService,
  makeUserRepo,
} from '../../test/helpers/card-game-fakes.js';

const USERS = [
  { id: MJ_ID, username: 'mj' },
  { id: PLAYER_ID, username: 'alice' },
  { id: OTHER_PLAYER_ID, username: 'bob' },
];

describe('CardGameQueries — decks multiples et confidentialité', () => {
  let cardGameRepo: InMemoryCardGameRepository;
  let queries: CardGameQueries;

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
    const campaignRepo = makeCampaignRepo();
    queries = new CardGameQueries(
      cardGameRepo,
      campaignRepo,
      makeUserRepo(USERS),
      makePermissionService(campaignRepo)
    );
  });

  it('retourne tous les decks accessibles et conserve les champs legacy du premier', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({ id: 1, name: 'Réserve A', deckType: '32' }),
      makeCardGameRecord({ id: 2, name: 'Réserve B', deckType: '54' })
    );

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    assert.equal(view.id, 1, 'compatibilité : les champs racine décrivent le premier deck');
    assert.equal(view.deckType, '32');
    assert.deepEqual(view.decks?.map((deck) => deck.id), [1, 2]);
    assert.deepEqual(view.decks?.map((deck) => deck.deckType), ['32', '54']);
    assert.deepEqual(view.decks?.map((deck) => deck.name), ['Réserve A', 'Réserve B']);
  });

  it('masque entièrement un deck privé aux non-autorisés', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ isPrivate: true, allowedUserIds: [PLAYER_ID] } as any),
        state: makeCardGameState({
          hands: { '2': ['c1'] },
          handRoles: { '2': 'player' },
        }),
      })
    );

    const forbiddenView = await queries.getCardGameView(CAMPAIGN_ID, OTHER_PLAYER_ID, 0);
    assert.equal(forbiddenView, null);

    const allowedView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(allowedView);
    assert.deepEqual(allowedView.decks?.map((deck) => deck.id), [1]);
    assert.equal(allowedView.decks?.[0].canAct, true);
  });

  it('laisse le MJ accéder à un deck privé sans l’ajouter à sa liste autorisée', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        settings: makeSettings({ isPrivate: true, allowedUserIds: [] } as any),
      })
    );

    const view = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(view);
    assert.deepEqual(view.decks?.map((deck) => deck.id), [1]);
    assert.equal(view.decks?.[0].canAct, true);
  });

  it('ne retourne aucune main vide, y compris pour son propriétaire ou le MJ', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: true, mjHandPublic: true }),
        state: makeCardGameState({
          hands: { '1': [], '2': [], '3': ['c2'] },
          handRoles: { '1': 'mj', '2': 'player', '3': 'player' },
        }),
      })
    );

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    assert.deepEqual(mjView.hands.map((hand) => hand.userId), [OTHER_PLAYER_ID]);

    const playerView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(playerView);
    assert.deepEqual(playerView.hands.map((hand) => hand.userId), [OTHER_PLAYER_ID]);
  });

  it('expose les nouveaux réglages avec leurs défauts pour un ancien deck', async () => {
    cardGameRepo.records.push(makeCardGameRecord());

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(view);
    assert.equal(view.settings.discardEnabled, true);
    assert.equal(view.settings.isPrivate, false);
    assert.deepEqual(view.settings.allowedUserIds, []);
    assert.equal(typeof view.settings.handEnabled, 'boolean');
    assert.equal(view.decks?.[0].discardCount, 0);
  });

  it('ne donne aucun accès spécial aux decks privés pour un administrateur hors ACL', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        id: 1,
        deckType: 'custom',
        settings: makeSettings({ isPrivate: true, allowedUserIds: [PLAYER_ID] } as any),
        state: makeCardGameState({
          cards: [{ id: 'secret', label: 'Carte secrète', imageUrl: 'https://example.com/secret.png' }],
          drawPile: ['secret'],
        }),
      }),
      makeCardGameRecord({ id: 2, deckType: '32' })
    );

    const view = await queries.getCardGameView(CAMPAIGN_ID, 99, 2);
    assert.ok(view);
    assert.deepEqual(view.decks?.map((deck) => deck.id), [2]);
    assert.equal(view.id, 2);
    assert.equal(JSON.stringify(view).includes('Carte secrète'), false);
  });
});
