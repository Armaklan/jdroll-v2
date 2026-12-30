import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CardGameQueries } from './card-game.queries.js';
import { CampaignNotFoundError, ForbiddenError } from '../errors/domain.errors.js';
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
  makeUserRepo,
  makePermissionService,
} from '../../test/helpers/card-game-fakes.js';
import type { CardGamePlayRecord } from '../types/card-game.js';

const USERS = [
  { id: MJ_ID, username: 'mj', avatar: 'mj.png' },
  { id: PLAYER_ID, username: 'alice', avatar: null },
  { id: OTHER_PLAYER_ID, username: 'bob', avatar: 'bob.png' },
];

function makePlay(overrides: Partial<CardGamePlayRecord> = {}): CardGamePlayRecord {
  return {
    id: 1,
    userId: PLAYER_ID,
    username: 'alice',
    cardId: 'c1',
    createdAt: '2026-01-01T10:00:00.000Z',
    topicId: null,
    postId: null,
    ...overrides,
  };
}

describe('CardGameQueries.getCardGameView', () => {
  let cardGameRepo: InMemoryCardGameRepository;

  beforeEach(() => {
    cardGameRepo = new InMemoryCardGameRepository();
  });

  function makeQueries(options: {
    campaign?: Parameters<typeof makeCampaignRepo>[0];
    assistantMjEnabled?: boolean;
  } = {}): CardGameQueries {
    const campaignRepo = makeCampaignRepo(options.campaign);
    return new CardGameQueries(
      cardGameRepo,
      campaignRepo,
      makeUserRepo(USERS),
      makePermissionService(campaignRepo, { assistantMjEnabled: options.assistantMjEnabled })
    );
  }

  it("leve CampaignNotFoundError si la campagne n'existe pas", async () => {
    const queries = makeQueries({ campaign: { id: 999 } });
    await assert.rejects(
      () => queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0),
      CampaignNotFoundError
    );
  });

  it("refuse un utilisateur qui n'est ni MJ, ni participant, ni admin", async () => {
    cardGameRepo.records.push(makeCardGameRecord());
    const queries = makeQueries();
    await assert.rejects(() => queries.getCardGameView(CAMPAIGN_ID, 99, 0), ForbiddenError);
  });

  it("retourne null quand aucun jeu n'est configure pour la campagne", async () => {
    const queries = makeQueries();
    assert.equal(await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0), null);
  });

  it('le MJ voit toutes les mains, tout l historique et canManage', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: false, mjHandPublic: false }),
        state: makeCardGameState({
          hands: { '2': ['c1'], '3': ['c2'], '1': ['c3'] },
          handRoles: { '2': 'player', '3': 'player', '1': 'mj' },
          plays: [makePlay({ id: 1, userId: 2 }), makePlay({ id: 2, userId: 3, username: 'bob', cardId: 'c2' })],
        }),
      })
    );
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);

    assert.ok(view);
    assert.equal(view.hands.length, 3, 'le MJ voit toutes les mains meme privees');
    assert.equal(view.recentPlays.length, 2, 'le MJ voit les cartes jouees de tous');
    assert.equal(view.canManage, true);
    assert.equal(view.ownHandEnabled, true, 'ownHandEnabled suit mjHandEnabled pour le MJ');
    assert.ok(view.hands.every((hand) => hand.handEnabled === true));
    assert.equal(view.hands.find((hand) => hand.userId === MJ_ID)?.isMj, true);
    assert.equal(view.hands.find((hand) => hand.userId === PLAYER_ID)?.isMj, false);
  });

  it('un joueur ne voit que sa main : aucune fuite des mains privees des autres', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: false, mjHandPublic: false }),
        state: makeCardGameState({
          hands: { '2': ['c1'], '3': ['c2'], '1': ['c3'] },
          handRoles: { '2': 'player', '3': 'player', '1': 'mj' },
        }),
      })
    );
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    assert.deepEqual(view.hands.map((hand) => hand.userId), [PLAYER_ID]);
    assert.deepEqual(view.hands[0].cards.map((card) => card.id), ['c1']);
    assert.equal(view.hands[0].isOwn, true);
    assert.equal(view.hands[0].handEnabled, true);
    assert.equal(view.canManage, false);
  });

  it('un joueur voit les mains des autres uniquement si leur visibilite publique est activee', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: true, mjHandPublic: false }),
        state: makeCardGameState({
          hands: { '2': ['c1'], '3': ['c2'], '1': ['c3'] },
          handRoles: { '2': 'player', '3': 'player', '1': 'mj' },
        }),
      })
    );
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    assert.deepEqual(
      view.hands.map((hand) => hand.userId).sort(),
      [PLAYER_ID, OTHER_PLAYER_ID],
      'main publique du autre joueur visible, main du MJ privee invisible'
    );

    cardGameRepo.records[0].settings = makeSettings({ playersHandPublic: true, mjHandPublic: true });
    const viewMjPublic = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(viewMjPublic);
    assert.deepEqual(
      viewMjPublic.hands.map((hand) => hand.userId).sort(),
      [MJ_ID, PLAYER_ID, OTHER_PLAYER_ID],
      'main du MJ visible quand mjHandPublic est active'
    );
  });

  it("l'historique d'un joueur est limite a ses propres cartes jouees", async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        state: makeCardGameState({
          plays: [
            makePlay({ id: 1, userId: PLAYER_ID, cardId: 'c1' }),
            makePlay({ id: 2, userId: OTHER_PLAYER_ID, username: 'bob', cardId: 'c2' }),
            makePlay({ id: 3, userId: PLAYER_ID, cardId: 'c3' }),
          ],
        }),
      })
    );
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    assert.deepEqual(view.recentPlays.map((play) => play.id), [3, 1]);
    assert.ok(view.recentPlays.every((play) => play.userId === PLAYER_ID));
  });

  it("limite l'historique aux 20 dernieres cartes, de la plus recente a la plus ancienne", async () => {
    const plays = Array.from({ length: 25 }, (_, i) =>
      makePlay({ id: i + 1, userId: MJ_ID, username: 'mj', cardId: 'c1' })
    );
    cardGameRepo.records.push(makeCardGameRecord({ state: makeCardGameState({ plays }) }));
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);

    assert.ok(view);
    assert.equal(view.recentPlays.length, 20);
    assert.equal(view.recentPlays[0].id, 25);
    assert.equal(view.recentPlays[19].id, 6);
  });

  it('expose les compteurs pioche/defausse et customCards selon le type de deck', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        deckType: 'custom',
        state: makeCardGameState({
          cards: [{ id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' }],
          drawPile: ['custom-1'],
          discardPile: ['custom-1', 'custom-1'],
        }),
      })
    );
    const queries = makeQueries();

    const customView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(customView);
    assert.equal(customView.deckCount, 1);
    assert.equal(customView.discardCount, 2);
    assert.deepEqual(customView.customCards, [
      { id: 'custom-1', label: 'Carte A', imageUrl: 'https://example.com/a.png' },
    ]);

    cardGameRepo.records[0] = makeCardGameRecord({ deckType: '32' });
    const standardView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(standardView);
    assert.deepEqual(standardView.customCards, [], 'pas de customCards pour un deck standard');
  });

  it('ownHandEnabled depend du role et des reglages de main', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandEnabled: false, mjHandEnabled: true }),
      })
    );
    const queries = makeQueries();

    const playerView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(playerView);
    assert.equal(playerView.ownHandEnabled, false);

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    assert.equal(mjView.ownHandEnabled, true);
  });

  it('un admin profil 2 non membre peut lire et configurer mais canManage reste false (pas de droits MJ)', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: false, mjHandPublic: false }),
        state: makeCardGameState({ hands: { '2': ['c1'] }, handRoles: { '2': 'player' } }),
      })
    );
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, 99, 2);

    assert.ok(view);
    assert.equal(view.canManage, false, 'canManage reflete uniquement les vrais droits MJ');
    assert.deepEqual(view.hands, [], 'aucune main privee ne fuite vers un non-membre');
    assert.deepEqual(view.recentPlays, []);
  });

  it('un MJ assistant avec le flag actif dispose des droits MJ de lecture', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: false, mjHandPublic: false }),
        state: makeCardGameState({
          hands: { '2': ['c1'], '3': ['c2'] },
          handRoles: { '2': 'player', '3': 'player' },
          plays: [makePlay({ id: 1, userId: 3, username: 'bob' })],
        }),
      })
    );
    const queries = makeQueries({
      campaign: { assistantIds: [PLAYER_ID] },
      assistantMjEnabled: true,
    });

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    assert.equal(view.canManage, true);
    assert.equal(view.hands.length, 2, 'le MJ assistant voit toutes les mains');
    assert.equal(view.recentPlays.length, 1, 'le MJ assistant voit tout l historique');
    assert.equal(view.ownHandEnabled, true, 'ownHandEnabled suit mjHandEnabled pour un MJ assistant');
  });

  it('un MJ assistant sans le flag est traite comme un simple joueur', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: false, mjHandPublic: false }),
        state: makeCardGameState({
          hands: { '2': ['c1'], '3': ['c2'] },
          handRoles: { '2': 'player', '3': 'player' },
        }),
      })
    );
    const queries = makeQueries({
      campaign: { assistantIds: [PLAYER_ID] },
      assistantMjEnabled: false,
    });

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    assert.equal(view.canManage, false);
    assert.deepEqual(view.hands.map((hand) => hand.userId), [PLAYER_ID]);
  });

  it('expose username, avatar, isMj, isOwn et handEnabled pour chaque main visible', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandPublic: true, mjHandPublic: true }),
        state: makeCardGameState({
          hands: { '1': ['c3'], '2': ['c1'] },
          handRoles: { '1': 'mj', '2': 'player' },
        }),
      })
    );
    const queries = makeQueries();

    const view = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);

    assert.ok(view);
    const mjHand = view.hands.find((hand) => hand.userId === MJ_ID);
    assert.ok(mjHand);
    assert.equal(mjHand.username, 'mj');
    assert.equal(mjHand.avatar, 'mj.png');
    assert.equal(mjHand.isMj, true);
    assert.equal(mjHand.isOwn, false);
    assert.equal(mjHand.handEnabled, true);

    const ownHand = view.hands.find((hand) => hand.userId === PLAYER_ID);
    assert.ok(ownHand);
    assert.equal(ownHand.username, 'alice');
    assert.equal(ownHand.avatar, null);
    assert.equal(ownHand.isMj, false);
    assert.equal(ownHand.isOwn, true);
    assert.equal(ownHand.handEnabled, true);
  });

  it("une ancienne main MJ privee ne devient jamais publique apres retrogradation du proprietaire", async () => {
    // L'utilisateur 3 était MJ (rôle persisté 'mj') mais est aujourd'hui simple joueur :
    // sa main reste régie par le rôle persisté, pas par ses droits actuels recalculés.
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({
          playersHandEnabled: true,
          playersHandPublic: true,
          mjHandEnabled: true,
          mjHandPublic: false,
        }),
        state: makeCardGameState({
          hands: { '3': ['c2'] },
          handRoles: { '3': 'mj' },
        }),
      })
    );
    const queries = makeQueries();

    const playerView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(playerView);
    assert.deepEqual(
      playerView.hands.map((hand) => hand.userId),
      [],
      'la main au rôle MJ persisté reste privee (mjHandPublic=false) meme si playersHandPublic=true et que le proprietaire est desormais joueur'
    );

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    const hand = mjView.hands.find((h) => h.userId === OTHER_PLAYER_ID);
    assert.ok(hand, 'le MJ voit la main');
    assert.equal(hand.isMj, true, 'isMj suit le role persiste');
    assert.equal(hand.handEnabled, true, 'handEnabled suit mjHandEnabled du role persiste');

    const ownerView = await queries.getCardGameView(CAMPAIGN_ID, OTHER_PLAYER_ID, 0);
    assert.ok(ownerView);
    assert.deepEqual(ownerView.hands.map((h) => h.userId), [OTHER_PLAYER_ID], 'le proprietaire voit sa propre main');
  });

  it('fail closed : une main sans role connu est invisible pour TOUT le monde', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({ playersHandEnabled: true, playersHandPublic: true, mjHandPublic: true }),
        state: makeCardGameState({
          hands: { '3': ['c2'] },
          handRoles: {},
        }),
      })
    );
    const queries = makeQueries();

    const playerView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(playerView);
    assert.deepEqual(playerView.hands, [], 'aucune main au role inconnu ne fuite vers un autre joueur');

    const ownerView = await queries.getCardGameView(CAMPAIGN_ID, OTHER_PLAYER_ID, 0);
    assert.ok(ownerView);
    assert.deepEqual(ownerView.hands, [], 'meme le proprietaire ne voit pas une main au role inconnu (fail closed)');

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    assert.deepEqual(mjView.hands, [], 'la vue MJ ignore aussi les mains au role inconnu');
  });

  it('regle explicite : une main desactivee est invisible pour le proprietaire, les autres membres et la vue MJ', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({
          playersHandEnabled: false,
          playersHandPublic: true,
          mjHandEnabled: false,
          mjHandPublic: true,
        }),
        state: makeCardGameState({
          hands: { '1': ['c3'], '2': ['c1'], '3': ['c2'] },
          handRoles: { '1': 'mj', '2': 'player', '3': 'player' },
        }),
      })
    );
    const queries = makeQueries();

    const ownerView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(ownerView);
    assert.deepEqual(ownerView.hands, [], 'le proprietaire ne voit pas sa propre main desactivee');

    const otherView = await queries.getCardGameView(CAMPAIGN_ID, OTHER_PLAYER_ID, 0);
    assert.ok(otherView);
    assert.deepEqual(otherView.hands, [], 'un autre membre ne voit pas les mains desactivees, meme publiques');

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    assert.deepEqual(mjView.hands, [], 'la vue MJ ignore aussi les mains desactivees');
  });

  it('une main desactivee nest visible pour personne, meme publique et meme en vue MJ', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({
          playersHandEnabled: false,
          playersHandPublic: true,
          mjHandEnabled: true,
          mjHandPublic: false,
        }),
        state: makeCardGameState({
          hands: { '3': ['c2'] },
          handRoles: { '3': 'player' },
        }),
      })
    );
    const queries = makeQueries();

    const playerView = await queries.getCardGameView(CAMPAIGN_ID, PLAYER_ID, 0);
    assert.ok(playerView);
    assert.deepEqual(playerView.hands, [], 'main desactivee invisible pour un non-MJ, meme publique');

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    assert.deepEqual(mjView.hands, [], 'main desactivee invisible aussi en vue MJ');

    const ownerView = await queries.getCardGameView(CAMPAIGN_ID, OTHER_PLAYER_ID, 0);
    assert.ok(ownerView);
    assert.deepEqual(ownerView.hands, [], 'main desactivee invisible aussi pour son proprietaire');
  });

  it('seules les mains actives sont exposees, avec handEnabled selon le role persiste', async () => {
    cardGameRepo.records.push(
      makeCardGameRecord({
        settings: makeSettings({
          playersHandEnabled: true,
          playersHandPublic: true,
          mjHandEnabled: false,
          mjHandPublic: true,
        }),
        state: makeCardGameState({
          hands: { '2': ['c1'], '3': ['c2'] },
          handRoles: { '2': 'player', '3': 'mj' },
        }),
      })
    );
    const queries = makeQueries();

    const mjView = await queries.getCardGameView(CAMPAIGN_ID, MJ_ID, 0);
    assert.ok(mjView);
    assert.deepEqual(
      mjView.hands.map((h) => h.userId),
      [PLAYER_ID],
      'la main mj desactivee (mjHandEnabled=false) est ignoree, meme en vue MJ'
    );
    assert.equal(mjView.hands[0].handEnabled, true, 'main player active : playersHandEnabled=true');
  });
});
