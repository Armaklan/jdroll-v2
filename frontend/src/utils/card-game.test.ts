import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_GAME_FEATURE_FLAG,
  CARD_GAME_EXPERIMENTAL_WARNING,
  CARD_GAME_FACEDOWN_TESTID,
  CARD_GAME_FACEDOWN_TITLE,
  CARD_DECK_TYPE_LABELS,
  getDeckTypeLabel,
  validateCustomCards,
  isValidCustomCardImage,
  buildCardGameUpdatePayload,
  isHandVisibleToViewer,
  canActOnHand,
  shouldShowCardGameLink,
  getOwnHand,
  getCardTileTestId,
  getCardTileTitle,
  canAccessCardGameAdmin,
} from './card-game';
import type {
  CardGameHand,
  CardGameSettings,
  CardGameView,
} from '../types/card-game';

const baseSettings: CardGameSettings = {
  playersHandEnabled: true,
  playersHandPublic: false,
  mjHandEnabled: true,
  mjHandPublic: false,
};

function makeHand(overrides: Partial<CardGameHand> = {}): CardGameHand {
  return {
    userId: 42,
    username: 'joueur',
    avatar: null,
    isMj: false,
    isOwn: false,
    handEnabled: true,
    cards: [{ id: 'c1', label: 'As de cœur', imageUrl: null }],
    ...overrides,
  };
}

function makeView(overrides: Partial<CardGameView> = {}): CardGameView {
  return {
    id: 1,
    name: 'Réserve test',
    campaignId: 7,
    deckType: '32',
    settings: { ...baseSettings },
    customCards: [],
    deckCount: 32,
    discardCount: 0,
    hands: [],
    recentPlays: [],
    canManage: false,
    ownHandEnabled: true,
    ...overrides,
  };
}

describe('card-game constants', () => {
  it('expose le flag et l’avertissement expérimental du contrat', () => {
    assert.strictEqual(CARD_GAME_FEATURE_FLAG, 'card-games');
    assert.strictEqual(
      CARD_GAME_EXPERIMENTAL_WARNING,
      'Cette fonctionnalité est encore expérimentale.'
    );
  });

  it('labelle chaque type de deck', () => {
    assert.strictEqual(Object.keys(CARD_DECK_TYPE_LABELS).sort().join(','), '32,54,custom,tarot');
    assert.ok(CARD_DECK_TYPE_LABELS['32'].length > 0);
    assert.ok(CARD_DECK_TYPE_LABELS['54'].length > 0);
    assert.ok(CARD_DECK_TYPE_LABELS.tarot.length > 0);
    assert.ok(CARD_DECK_TYPE_LABELS.custom.length > 0);
  });

  it('expose un identifiant et un titre génériques pour les tuiles face cachée', () => {
    assert.ok(CARD_GAME_FACEDOWN_TESTID.length > 0);
    assert.ok(CARD_GAME_FACEDOWN_TITLE.length > 0);
  });
});

describe('getDeckTypeLabel', () => {
  it('retourne le libellé du type de deck', () => {
    assert.strictEqual(getDeckTypeLabel('32'), CARD_DECK_TYPE_LABELS['32']);
    assert.strictEqual(getDeckTypeLabel('tarot'), CARD_DECK_TYPE_LABELS.tarot);
  });

  it('retourne null quand aucun jeu n’est configuré', () => {
    assert.strictEqual(getDeckTypeLabel(null), null);
  });
});

describe('isValidCustomCardImage', () => {
  it('accepte les URL HTTP(S)', () => {
    assert.strictEqual(isValidCustomCardImage('https://exemple.com/carte.png'), true);
    assert.strictEqual(isValidCustomCardImage('http://exemple.com/carte.png'), true);
    assert.strictEqual(isValidCustomCardImage('  https://exemple.com/carte.png  '), true);
  });

  it('accepte les chemins /files/ sûrs (uploads relatifs)', () => {
    assert.strictEqual(isValidCustomCardImage('/files/abc123.png'), true);
    assert.strictEqual(isValidCustomCardImage('/files/cartes/as-de-coeur.png'), true);
  });

  it('accepte les chemins backend /api/card-images/ sûrs', () => {
    assert.strictEqual(isValidCustomCardImage('/api/card-images/12'), true);
    assert.strictEqual(isValidCustomCardImage('/api/card-images/as-de-coeur.svg'), true);
  });

  it('refuse les chaînes vides et les schémas dangereux', () => {
    assert.strictEqual(isValidCustomCardImage(''), false);
    assert.strictEqual(isValidCustomCardImage('   '), false);
    assert.strictEqual(isValidCustomCardImage('javascript:alert(1)'), false);
    assert.strictEqual(isValidCustomCardImage('data:image/png;base64,xxxx'), false);
    assert.strictEqual(isValidCustomCardImage('ftp://exemple.com/carte.png'), false);
    assert.strictEqual(isValidCustomCardImage('//exemple.com/carte.png'), false);
  });

  it('refuse les chemins relatifs et les traversées de répertoire', () => {
    assert.strictEqual(isValidCustomCardImage('images/carte.png'), false);
    assert.strictEqual(isValidCustomCardImage('/images/carte.png'), false);
    assert.strictEqual(isValidCustomCardImage('/files/'), false);
    assert.strictEqual(isValidCustomCardImage('/files/../secret.txt'), false);
    assert.strictEqual(isValidCustomCardImage('/files/../../etc/passwd'), false);
    assert.strictEqual(isValidCustomCardImage('/files/a b.png'), false);
  });

  it('refuse les chemins /api/card-images/ invalides et les autres chemins /api/', () => {
    assert.strictEqual(isValidCustomCardImage('/api/card-images/'), false);
    assert.strictEqual(isValidCustomCardImage('/api/card-images/../secret'), false);
    assert.strictEqual(isValidCustomCardImage('/api/card-images/a b.svg'), false);
    assert.strictEqual(isValidCustomCardImage('/api/other/12'), false);
  });
});

describe('validateCustomCards', () => {
  it('exige au moins une carte', () => {
    assert.ok(validateCustomCards([]));
  });

  it('exige un libellé et une image pour chaque carte', () => {
    assert.ok(validateCustomCards([{ label: '', imageUrl: 'https://x/y.png' }]));
    assert.ok(validateCustomCards([{ label: 'As', imageUrl: '' }]));
    assert.ok(validateCustomCards([{ label: '  ', imageUrl: '  ' }]));
    assert.strictEqual(
      validateCustomCards([{ label: 'As', imageUrl: 'https://x/y.png' }]),
      null
    );
    assert.strictEqual(
      validateCustomCards([{ label: 'As', imageUrl: '/files/abc123.png' }]),
      null
    );
    assert.strictEqual(
      validateCustomCards([{ label: 'As', imageUrl: '/api/card-images/12' }]),
      null
    );
  });

  it('refuse les images qui ne sont ni une URL HTTP(S) ni un chemin /files/ sûr', () => {
    assert.ok(validateCustomCards([{ label: 'As', imageUrl: 'javascript:alert(1)' }]));
    assert.ok(validateCustomCards([{ label: 'As', imageUrl: 'data:image/png;base64,x' }]));
    assert.ok(validateCustomCards([{ label: 'As', imageUrl: 'images/carte.png' }]));
    assert.ok(validateCustomCards([{ label: 'As', imageUrl: '/files/../secret.png' }]));
  });

  it('refuse plus de 200 cartes', () => {
    const cards = Array.from({ length: 201 }, (_, i) => ({
      label: `Carte ${i}`,
      imageUrl: `https://x/${i}.png`,
    }));
    assert.ok(validateCustomCards(cards));
    const okCards = cards.slice(0, 200);
    assert.strictEqual(validateCustomCards(okCards), null);
  });
});

describe('buildCardGameUpdatePayload', () => {
  const settings = { ...baseSettings };

  it('mappe le choix « aucun » sur deckType null sans cartes custom', () => {
    const payload = buildCardGameUpdatePayload({
      deckChoice: 'none',
      customCards: [{ label: 'As', imageUrl: 'https://x/y.png' }],
      settings,
    });
    assert.strictEqual(payload.deckType, null);
    assert.strictEqual(payload.customCards, undefined);
    assert.deepStrictEqual(payload.playersHandEnabled, settings.playersHandEnabled);
    assert.deepStrictEqual(payload.playersHandPublic, settings.playersHandPublic);
    assert.deepStrictEqual(payload.mjHandEnabled, settings.mjHandEnabled);
    assert.deepStrictEqual(payload.mjHandPublic, settings.mjHandPublic);
  });

  it('mappe un deck standard sans cartes custom', () => {
    const payload = buildCardGameUpdatePayload({
      deckChoice: '54',
      customCards: [],
      settings,
    });
    assert.strictEqual(payload.deckType, '54');
    assert.strictEqual(payload.customCards, undefined);
  });

  it('inclut les cartes custom nettoyées pour un deck personnalisé', () => {
    const payload = buildCardGameUpdatePayload({
      deckChoice: 'custom',
      customCards: [
        { label: '  As  ', imageUrl: ' https://x/y.png ' },
        { label: '', imageUrl: '' },
      ],
      settings,
    });
    assert.strictEqual(payload.deckType, 'custom');
    assert.deepStrictEqual(payload.customCards, [
      { label: 'As', imageUrl: 'https://x/y.png' },
    ]);
  });
});

describe('isHandVisibleToViewer', () => {
  it('la main propre active est visible par son propriétaire', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    assert.strictEqual(
      isHandVisibleToViewer(hand, baseSettings, { userId: 42, isMj: false }),
      true
    );
  });

  it('une main désactivée est invisible pour TOUS : propriétaire, MJ et autres joueurs (premier garde)', () => {
    const disabled = makeHand({ userId: 42, handEnabled: false });
    const publicSettings: CardGameSettings = {
      ...baseSettings,
      playersHandPublic: true,
      mjHandPublic: true,
    };
    // Propriétaire
    assert.strictEqual(
      isHandVisibleToViewer(disabled, publicSettings, { userId: 42, isMj: false }),
      false
    );
    // MJ
    assert.strictEqual(
      isHandVisibleToViewer(disabled, publicSettings, { userId: 1, isMj: true }),
      false
    );
    // Autre joueur (même si publique)
    assert.strictEqual(
      isHandVisibleToViewer(disabled, publicSettings, { userId: 7, isMj: false }),
      false
    );
  });

  it('le MJ voit toutes les mains actives', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    assert.strictEqual(
      isHandVisibleToViewer(hand, baseSettings, { userId: 1, isMj: true }),
      true
    );
    const mjHand = makeHand({ userId: 1, isMj: true, handEnabled: true });
    assert.strictEqual(
      isHandVisibleToViewer(mjHand, baseSettings, { userId: 1, isMj: true }),
      true
    );
  });

  it('le MJ ne voit pas une main désactivée', () => {
    const disabled = makeHand({ userId: 42, handEnabled: false });
    assert.strictEqual(
      isHandVisibleToViewer(disabled, baseSettings, { userId: 1, isMj: true }),
      false
    );
  });

  it('un joueur ne voit pas la main privée d’un autre joueur', () => {
    const hand = makeHand({ userId: 42 });
    assert.strictEqual(
      isHandVisibleToViewer(hand, baseSettings, { userId: 7, isMj: false }),
      false
    );
  });

  it('un joueur voit la main d’un autre joueur si elle est activée et publique', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    const publicSettings: CardGameSettings = {
      ...baseSettings,
      playersHandPublic: true,
    };
    assert.strictEqual(
      isHandVisibleToViewer(hand, publicSettings, { userId: 7, isMj: false }),
      true
    );
  });

  it('un joueur ne voit pas une main désactivée, même si publique', () => {
    const disabled = makeHand({ userId: 42, handEnabled: false });
    const publicSettings: CardGameSettings = {
      ...baseSettings,
      playersHandPublic: true,
      playersHandEnabled: true,
    };
    assert.strictEqual(
      isHandVisibleToViewer(disabled, publicSettings, { userId: 7, isMj: false }),
      false
    );
  });

  it('la main du MJ suit son caractère public et son activation', () => {
    const mjHand = makeHand({ userId: 1, isMj: true, handEnabled: true });
    assert.strictEqual(
      isHandVisibleToViewer(mjHand, baseSettings, { userId: 7, isMj: false }),
      false
    );
    const publicMjSettings: CardGameSettings = {
      ...baseSettings,
      mjHandPublic: true,
    };
    assert.strictEqual(
      isHandVisibleToViewer(mjHand, publicMjSettings, { userId: 7, isMj: false }),
      true
    );
    const disabledMjHand = makeHand({ userId: 1, isMj: true, handEnabled: false });
    assert.strictEqual(
      isHandVisibleToViewer(disabledMjHand, publicMjSettings, { userId: 7, isMj: false }),
      false
    );
  });
});

describe('canActOnHand', () => {
  it('autorise les actions sur sa propre main activée si ownHandEnabled', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    assert.strictEqual(
      canActOnHand({ hand, isOwn: true, ownHandEnabled: true, canManage: false }),
      true
    );
  });

  it('interdit toute action sur une main désactivée, y compris pour le MJ', () => {
    const disabled = makeHand({ userId: 42, handEnabled: false });
    assert.strictEqual(
      canActOnHand({ hand: disabled, isOwn: true, ownHandEnabled: true, canManage: false }),
      false
    );
    assert.strictEqual(
      canActOnHand({ hand: disabled, isOwn: false, ownHandEnabled: false, canManage: true }),
      false
    );
  });

  it('interdit les actions sur sa propre main si ownHandEnabled est faux', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    assert.strictEqual(
      canActOnHand({ hand, isOwn: true, ownHandEnabled: false, canManage: false }),
      false
    );
  });

  it('autorise le MJ à agir sur une main activée d’un autre membre', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    assert.strictEqual(
      canActOnHand({ hand, isOwn: false, ownHandEnabled: false, canManage: true }),
      true
    );
  });

  it('interdit à un non-MJ d’agir sur la main d’un autre membre', () => {
    const hand = makeHand({ userId: 42, handEnabled: true });
    assert.strictEqual(
      canActOnHand({ hand, isOwn: false, ownHandEnabled: true, canManage: false }),
      false
    );
  });
});

describe('getCardTileTestId / getCardTileTitle (tuile face cachée)', () => {
  it('utilise un identifiant générique face cachée, sans l’identifiant de la carte', () => {
    const testId = getCardTileTestId(true, 'card-game-card-secret-id-123');
    assert.strictEqual(testId, CARD_GAME_FACEDOWN_TESTID);
    assert.ok(!String(testId).includes('secret-id-123'));
  });

  it('ne fuit pas le libellé dans le titre face cachée', () => {
    const title = getCardTileTitle('As de cœur', true);
    assert.strictEqual(title, CARD_GAME_FACEDOWN_TITLE);
    assert.ok(!title.includes('As de cœur'));
  });

  it('laisse passer l’identifiant et le libellé face visible', () => {
    assert.strictEqual(getCardTileTestId(false, 'card-game-card-c1'), 'card-game-card-c1');
    assert.strictEqual(getCardTileTestId(false, undefined), undefined);
    assert.strictEqual(getCardTileTitle('As de cœur', false), 'As de cœur');
  });
});

describe('canAccessCardGameAdmin', () => {
  it('autorise le MJ propriétaire, même profil 1', () => {
    assert.strictEqual(canAccessCardGameAdmin({ id: 5, profil: 1 }, 5), true);
    assert.strictEqual(canAccessCardGameAdmin({ id: 5, profil: 0 }, 5), true);
  });

  it('autorise un administrateur profil 2 non propriétaire', () => {
    assert.strictEqual(canAccessCardGameAdmin({ id: 9, profil: 2 }, 5), true);
  });

  it('refuse un simple profil 1 non propriétaire', () => {
    assert.strictEqual(canAccessCardGameAdmin({ id: 9, profil: 1 }, 5), false);
    assert.strictEqual(canAccessCardGameAdmin({ id: 9, profil: 0 }, 5), false);
    assert.strictEqual(canAccessCardGameAdmin({ id: 9, profil: 3 }, 5), false);
  });

  it('refuse sans utilisateur ou sans campagne chargée', () => {
    assert.strictEqual(canAccessCardGameAdmin(null, 5), false);
    assert.strictEqual(canAccessCardGameAdmin(undefined, 5), false);
    assert.strictEqual(canAccessCardGameAdmin({ id: 5, profil: 2 }, null), false);
    assert.strictEqual(canAccessCardGameAdmin({ id: 5, profil: 2 }, 0), false);
  });
});

describe('shouldShowCardGameLink', () => {
  const visible = {
    isFeatureEnabled: true,
    isFeaturesLoading: false,
    isCampaignMember: true,
    isGameLoading: false,
    hasGame: true,
  };

  it('affiche le lien uniquement si flag actif, membre et jeu configuré', () => {
    assert.strictEqual(shouldShowCardGameLink(visible), true);
    assert.strictEqual(
      shouldShowCardGameLink({ ...visible, isFeatureEnabled: false }),
      false
    );
    assert.strictEqual(
      shouldShowCardGameLink({ ...visible, isCampaignMember: false }),
      false
    );
    assert.strictEqual(shouldShowCardGameLink({ ...visible, hasGame: false }), false);
  });

  it('ne l’affiche pas pendant le chargement des flags ou du jeu', () => {
    assert.strictEqual(
      shouldShowCardGameLink({ ...visible, isFeaturesLoading: true }),
      false
    );
    assert.strictEqual(
      shouldShowCardGameLink({ ...visible, isGameLoading: true }),
      false
    );
  });
});

describe('getOwnHand', () => {
  it('retourne la main de l’utilisateur courant', () => {
    const own = makeHand({ userId: 42, isOwn: true });
    const other = makeHand({ userId: 7 });
    const view = makeView({ hands: [other, own] });
    assert.strictEqual(getOwnHand(view, 42), own);
  });

  it('retourne null si la main est absente', () => {
    const view = makeView({ hands: [makeHand({ userId: 7 })] });
    assert.strictEqual(getOwnHand(view, 42), null);
    assert.strictEqual(getOwnHand(null, 42), null);
  });
});
