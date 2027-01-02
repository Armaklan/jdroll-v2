import { test, expect, APIRequestContext, Page } from '@playwright/test';
import { execSync } from 'child_process';

/**
 * Tests E2E de la fonctionnalité « Jeu de cartes » (feature flag "card-games").
 *
 * Couvre :
 * - flag OFF : aucun lien « Jeu de cartes » (header, footer, recherche flottante),
 *   pas d'onglet d'administration, route directe protégée ;
 * - flag ON : onglet d'administration dans la configuration de campagne
 *   (avertissement expérimental, choix du deck, toggles mains/visibilité, sauvegarde) ;
 * - menus header / footer / recherche flottante : lien « Jeu de cartes » uniquement
 *   si flag actif, membre et jeu configuré (les maps « Cartes » sont préservées) ;
 * - page de jeu : compteurs, pioche, main propre, jouer/défausser/mélanger ;
 * - deck custom avec upload unitaire et chemin /files/ relatif ;
 * - actions dans un topic : piocher puis jouer avec création des posts ;
 * - visibilité privée / publique des mains entre joueurs ;
 * - erreur de chargement et droits d'administration.
 *
 * Mode serial : les tests partagent l'état global du feature flip (base de données).
 */

test.describe.configure({ mode: 'serial' });

const PASSWORD = 'Password123';
const WARNING = 'Cette fonctionnalité est encore expérimentale.';
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGP4z8DAgMAAH+8D/STLRHYAAAAASUVORK5CYII=';

interface AuthResponse {
  token: string;
  user: { id: number; username: string };
}

function execSql(sql: string): void {
  execSync('docker exec -i jdroll-mysql mysql -ujdroll -pjdroll jdroll', {
    input: sql,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}

async function registerUser(request: APIRequestContext, username: string): Promise<AuthResponse> {
  const response = await request.post('/api/auth/register', {
    data: {
      username,
      mail: `${username.toLowerCase()}@example.com`,
      password: PASSWORD,
      website: '',
      elapsedMs: 10000,
    },
  });
  expect(response.ok()).toBeTruthy();
  return response.json();
}

async function createCampaign(
  request: APIRequestContext,
  token: string,
  name: string
): Promise<number> {
  const response = await request.post('/api/campaigns', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      name,
      systeme: 'D&D 5e',
      univers: 'Test',
      description: 'Campagne de test du jeu de cartes',
      nbJoueurs: 5,
    },
  });
  expect(response.ok()).toBeTruthy();
  const { campaign } = await response.json();
  return campaign.id as number;
}

async function joinAndAccept(
  request: APIRequestContext,
  campaignId: number,
  mjToken: string,
  player: AuthResponse
): Promise<void> {
  const joinResponse = await request.post(`/api/campaigns/${campaignId}/join`, {
    headers: { Authorization: `Bearer ${player.token}` },
  });
  expect(joinResponse.ok()).toBeTruthy();
  const acceptResponse = await request.post(
    `/api/campaigns/${campaignId}/participants/${player.user.id}/accept`,
    { headers: { Authorization: `Bearer ${mjToken}` } }
  );
  expect(acceptResponse.ok()).toBeTruthy();
}

async function createTopic(
  request: APIRequestContext,
  campaignId: number,
  mjToken: string,
  title: string
): Promise<number> {
  const sectionResponse = await request.post(`/api/campaigns/${campaignId}/sections`, {
    headers: { Authorization: `Bearer ${mjToken}` },
    data: { title: `Section ${title}` },
  });
  expect(sectionResponse.ok()).toBeTruthy();
  const { section } = await sectionResponse.json();

  const topicResponse = await request.post(`/api/sections/${section.id}/topics`, {
    headers: { Authorization: `Bearer ${mjToken}` },
    data: { title, firstPostContent: '<p>Premier message</p>' },
  });
  expect(topicResponse.ok()).toBeTruthy();
  const { topic } = await topicResponse.json();
  return topic.id as number;
}

async function setBrowserToken(page: Page, token: string): Promise<void> {
  await page.addInitScript((t: string) => {
    localStorage.setItem('jdroll_token', t);
  }, token);
}

test.describe('Jeu de cartes (feature flip card-games)', () => {
  let adminToken: string;

  test.beforeAll(async ({ request }) => {
    const loginResponse = await request.post('/api/auth/login', {
      data: { username: 'admin', password: 'password' },
    });
    expect(loginResponse.ok()).toBeTruthy();
    adminToken = (await loginResponse.json()).token;
  });

  const setCardGamesFeature = async (request: APIRequestContext, enabled: boolean) => {
    const response = await request.put('/api/features/card-games', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { enabled },
    });
    expect(response.ok()).toBeTruthy();
  };

  test.afterAll(async ({ request }) => {
    // Nettoyage : désactiver la feature pour ne pas impacter les autres suites
    if (adminToken) {
      await setCardGamesFeature(request, false);
    }
  });

  test('Flag OFF : aucun lien « Jeu de cartes », pas d’onglet admin, route directe protégée', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, false);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_off_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Off ${suffix}`);

    await setBrowserToken(page, mj.token);

    // Forum de la campagne : ni header ni footer ne proposent « Jeu de cartes »
    await page.goto(`/forum/${campaignId}`);
    await expect(page.getByTestId('card-game-nav-link')).toHaveCount(0, { timeout: 10000 });
    // Les maps « Cartes » restent présentes (libellé préservé)
    await expect(page.getByRole('link', { name: 'Cartes' }).first()).toBeVisible();

    // Recherche flottante : pas d'accès rapide « Jeu de cartes »
    await page.getByRole('button', { name: /Rechercher dans la campagne/i }).click();
    await expect(page.getByTestId('card-game-floating-link')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Administration : pas d'onglet « Jeu de cartes »
    await page.goto(`/campaigns/${campaignId}/edit`);
    const tabs = page.getByTestId('campaign-form-tabs-scroll');
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await expect(tabs.getByRole('button', { name: /Jeu de cartes/i })).toHaveCount(0);

    // Route directe protégée : pas de panneau de jeu
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toHaveCount(0, { timeout: 10000 });
  });

  test('Flag ON : onglet d’administration et configuration du jeu', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_admin_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Admin ${suffix}`);

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/edit`);

    const tabs = page.getByTestId('campaign-form-tabs-scroll');
    await expect(tabs).toBeVisible({ timeout: 10000 });
    const tab = tabs.getByRole('button', { name: /Jeu de cartes/i });
    await expect(tab).toBeVisible();
    await tab.click();

    const config = page.getByTestId('card-game-config');
    await expect(config).toBeVisible();
    await expect(config.getByText(WARNING)).toBeVisible();

    // Ajouter un deck de 32 cartes avec une main individuelle par membre.
    await page.getByTestId('card-game-add-deck').click();
    await page.getByTestId('card-game-deck-type-0').selectOption('32');
    await expect(page.getByTestId('card-game-players-hand-public-0')).toHaveCount(0);
    await expect(page.getByTestId('card-game-mj-hand-public-0')).toHaveCount(0);
    await page.getByTestId('card-game-hand-enabled-0').check();

    // Les mains sont privées par défaut (cases Publique décochées).
    await expect(page.getByTestId('card-game-players-hand-public-0')).toBeVisible();
    await expect(page.getByTestId('card-game-players-hand-public-0')).not.toBeChecked();
    await expect(page.getByTestId('card-game-mj-hand-public-0')).not.toBeChecked();
    await page.getByTestId('card-game-players-hand-public-0').check();

    // Le bouton de sauvegarde ne soumet pas le formulaire campagne englobant.
    await page.getByTestId('card-game-save').click();
    await expect(page.getByTestId('card-game-config-success')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}/edit`));

    // Persistance après rechargement.
    await page.reload();
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();
    await expect(page.getByTestId('card-game-deck-type-0')).toHaveValue('32', { timeout: 10000 });
    await expect(page.getByTestId('card-game-hand-enabled-0')).toBeChecked();
    await expect(page.getByTestId('card-game-players-hand-public-0')).toBeChecked();
    await expect(page.getByTestId('card-game-mj-hand-public-0')).not.toBeChecked();
    await expect(page.getByTestId('card-game-discard-enabled-0')).toBeChecked();
  });

  test('Administration : deck custom avec upload unitaire et URL relative /files/', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_custom_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Custom ${suffix}`);

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/edit`);
    const tabs = page.getByTestId('campaign-form-tabs-scroll');
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();

    await page.getByTestId('card-game-add-deck').click();
    await page.getByTestId('card-game-deck-type-0').selectOption('custom');
    await page.getByTestId('card-game-add-custom-card-0').click();
    await page.getByTestId('card-game-custom-label-0-0').fill('As personnalisé');
    await page.getByTestId('card-game-custom-file-0-0').setInputFiles({
      name: 'as.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await expect(page.getByTestId('card-game-custom-image-0-0')).toHaveValue(/^\/files\/\d+\//, {
      timeout: 10000,
    });

    await page.getByTestId('card-game-add-custom-card-0').click();
    await page.getByTestId('card-game-custom-label-0-1').fill('Carte web');
    await page.getByTestId('card-game-custom-image-0-1').fill('https://example.com/carte.png');
    await page.getByTestId('card-game-hand-enabled-0').check();
    await page.getByTestId('card-game-save').click();
    await expect(page.getByTestId('card-game-config-success')).toBeVisible({ timeout: 10000 });

    // Les deux cartes, dont le chemin relatif issu de l'upload, sont persistées.
    await page.reload();
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();
    await expect(page.getByTestId('card-game-deck-type-0')).toHaveValue('custom');
    await expect(page.getByTestId('card-game-custom-label-0-0')).toHaveValue('As personnalisé');
    await expect(page.getByTestId('card-game-custom-image-0-0')).toHaveValue(/^\/files\/\d+\//);
    await expect(page.getByTestId('card-game-custom-label-0-1')).toHaveValue('Carte web');
    await expect(page.getByTestId('card-game-custom-image-0-1')).toHaveValue('https://example.com/carte.png');

    const getResponse = await request.get(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    const getBody = await getResponse.json();
    const deckId = getBody.game.decks[0].id;
    const drawResponse = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { deckId },
    });
    expect(drawResponse.ok()).toBeTruthy();
    const drawBody = await drawResponse.json();
    expect(['As personnalisé', 'Carte web']).toContain(drawBody.card.label);
    expect(drawBody.game.decks[0].deckCount).toBe(1);
    expect(drawBody.game.decks[0].customCards).toHaveLength(2);
  });

  test('Administration : GET en échec → erreur + Réessayer, aucun formulaire de sauvegarde', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_loaderr_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG LoadErr ${suffix}`);

    // Le GET de configuration échoue (simulation panne backend)
    await page.route(`**/api/campaigns/${campaignId}/card-game`, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Panne simulée du backend' }),
        });
      } else {
        await route.continue();
      }
    });

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/edit`);

    const tabs = page.getByTestId('campaign-form-tabs-scroll');
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();

    // Erreur affichée + bouton Réessayer
    await expect(page.getByTestId('card-game-config-load-error')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-retry')).toBeVisible();

    // Surtout : aucun formulaire de sauvegarde actif pendant la panne.
    await expect(page.getByTestId('card-game-save')).toHaveCount(0);
    await expect(page.getByTestId('card-game-add-deck')).toHaveCount(0);

    // Réessayer après rétablissement du backend : le formulaire réapparaît.
    await page.unroute(`**/api/campaigns/${campaignId}/card-game`);
    await page.getByTestId('card-game-retry').click();
    await expect(page.getByTestId('card-game-add-deck')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-save')).toBeVisible();
  });

  test('Administration : onglet refusé à un profil 1 non propriétaire (MJ propriétaire ou profil 2 uniquement)', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_perm_mj_${suffix}`);
    const member = await registerUser(request, `e2e_cg_perm_pl_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Perm ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, member);
    // L'inscription crée un profil 0 : on le passe explicitement en profil 1
    // pour couvrir le garde frontend qui autorise ce profil à ouvrir l'édition.
    execSql(`UPDATE user SET profil = 1 WHERE id = ${member.user.id};`);

    // Le membre simple (profil 1, non propriétaire) ouvre la page d'édition :
    // l'onglet « Jeu de cartes » ne doit pas lui être proposé
    await setBrowserToken(page, member.token);
    await page.goto(`/campaigns/${campaignId}/edit`);
    const tabs = page.getByTestId('campaign-form-tabs-scroll');
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await expect(tabs.getByRole('button', { name: /Jeu de cartes/i })).toHaveCount(0);

    // Le MJ propriétaire, lui, voit l'onglet
    await setBrowserToken(page, mj.token);
    await page.reload();
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await expect(tabs.getByRole('button', { name: /Jeu de cartes/i })).toBeVisible();
  });

  test('Menus header / footer / recherche flottante : lien si jeu configuré, sinon absent', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_menu_${suffix}`);

    // Campagne SANS jeu configuré : le lien ne doit pas apparaître
    const emptyCampaignId = await createCampaign(request, mj.token, `E2E CG Menu Vide ${suffix}`);
    await setBrowserToken(page, mj.token);
    await page.goto(`/forum/${emptyCampaignId}`);
    await expect(page.getByTestId('card-game-nav-link')).toHaveCount(0, { timeout: 10000 });

    // Campagne AVEC jeu configuré (via l'API du contrat)
    const campaignId = await createCampaign(request, mj.token, `E2E CG Menu ${suffix}`);
    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: true,
        mjHandPublic: false,
      },
    });
    expect(putResponse.ok()).toBeTruthy();

    await page.goto(`/forum/${campaignId}`);
    // Header et footer (même composant CampaignNavActions) : au moins 2 occurrences
    const navLinks = page.getByTestId('card-game-nav-link');
    await expect(navLinks.first()).toBeVisible({ timeout: 10000 });
    expect(await navLinks.count()).toBeGreaterThanOrEqual(2);
    // Les maps « Cartes » sont toujours là, à côté
    await expect(page.getByRole('link', { name: 'Cartes' }).first()).toBeVisible();

    // Recherche flottante : accès rapide « Jeu de cartes » qui navigue vers la page de jeu
    await page.getByRole('button', { name: /Rechercher dans la campagne/i }).click();
    const floatingLink = page.getByTestId('card-game-floating-link');
    await expect(floatingLink).toBeVisible();
    await floatingLink.click();
    await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}/card-game`));
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
  });

  test('Page de jeu : compteurs, pioche et main propre', async ({ page, request }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_play_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Play ${suffix}`);

    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: true,
        mjHandPublic: false,
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    const deckId = putBody.game.decks[0].id;

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);

    const gamePage = page.getByTestId('card-game-page');
    await expect(gamePage).toBeVisible({ timeout: 10000 });
    await expect(gamePage.getByText(WARNING)).toBeVisible();
    await expect(page.getByTestId(`card-game-deck-count-${deckId}`)).toContainText('32');
    await expect(page.getByTestId(`card-game-discard-count-${deckId}`)).toContainText('0');

    // Une main vide n'est jamais affichée, même lorsqu'elle est activée.
    const ownHand = page.getByTestId(`card-game-own-hand-${deckId}`);
    await expect(ownHand).toHaveCount(0);

    // Piocher : la carte arrive dans la main propre, la pioche diminue.
    await page.getByTestId(`card-game-draw-${deckId}`).click();
    await expect(ownHand).toBeVisible({ timeout: 10000 });
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1, {
      timeout: 10000,
    });
    await expect(page.getByTestId(`card-game-deck-count-${deckId}`)).toContainText('31');

    // Les cartes standard sont servies par le backend avec une imageUrl
    // /api/card-images/<id> : la tuile affiche une balise img dont le SVG se charge.
    const cardImg = ownHand.locator('img').first();
    await expect(cardImg).toBeVisible({ timeout: 10000 });
    await expect
      .poll(
        async () =>
          cardImg.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
        { timeout: 10000 }
      )
      .toBeGreaterThan(0);
  });

  test('Mains : actives visibles, puis absentes chez le MJ et le joueur après PUT les désactivant', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_hands_mj_${suffix}`);
    const player = await registerUser(request, `e2e_cg_hands_pl_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Hands ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, player);

    // Mains activées (mains des joueurs publiques pour couvrir la visibilité)
    const putEnabled = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: true,
        mjHandEnabled: true,
        mjHandPublic: false,
      },
    });
    expect(putEnabled.ok()).toBeTruthy();
    const putEnabledBody = await putEnabled.json();
    const deckId = putEnabledBody.game.decks[0].id;

    // Le MJ et le joueur piochent chacun une carte dans leur main
    const mjDraw = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {},
    });
    expect(mjDraw.ok()).toBeTruthy();
    const playerDraw = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${player.token}` },
      data: {},
    });
    expect(playerDraw.ok()).toBeTruthy();

    // Chez le MJ : sa main propre et la main du joueur sont visibles
    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-own-hand-${deckId}`)).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByTestId(`card-game-hands-${deckId}`).getByText(player.user.username)
    ).toBeVisible({ timeout: 10000 });

    // Chez le joueur : sa propre main est visible
    await setBrowserToken(page, player.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-own-hand-${deckId}`)).toBeVisible({ timeout: 10000 });

    // PUT qui désactive les mains (même deck : l'état est préservé côté backend,
    // seul le masquage change)
    const putDisabled = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: false,
        playersHandPublic: true,
        mjHandEnabled: false,
        mjHandPublic: false,
      },
    });
    expect(putDisabled.ok()).toBeTruthy();

    // Chez le MJ : plus de main propre, plus de main des autres
    await setBrowserToken(page, mj.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-own-hand-${deckId}`)).toHaveCount(0, { timeout: 10000 });
    await expect(
      page.getByTestId(`card-game-hands-${deckId}`).getByText(player.user.username)
    ).toHaveCount(0);

    // Chez le joueur : plus de main propre
    await setBrowserToken(page, player.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-own-hand-${deckId}`)).toHaveCount(0, { timeout: 10000 });
  });

  test('Page de jeu : jouer, défausser et mélanger la défausse', async ({ page, request }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_actions_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Actions ${suffix}`);

    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: true,
        mjHandPublic: false,
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    const deckId = putBody.game.decks[0].id;

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });

    const drawButton = page.getByTestId(`card-game-draw-${deckId}`);
    const ownHand = page.getByTestId(`card-game-own-hand-${deckId}`);
    await drawButton.click();
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);
    await drawButton.click();
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(2);
    await expect(page.getByTestId(`card-game-deck-count-${deckId}`)).toContainText('30');

    // Jouer une carte de sa main : défausse + historique, sans toucher à la pioche.
    await ownHand.getByRole('button', { name: 'Jouer' }).first().click();
    await expect(page.getByTestId(`card-game-discard-count-${deckId}`)).toContainText('1');
    await expect(page.getByTestId(`card-game-deck-count-${deckId}`)).toContainText('30');
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);
    await expect(page.getByTestId(`card-game-recent-plays-${deckId}`).locator('li')).toHaveCount(1);

    // Piocher puis défausser une seconde carte.
    await drawButton.click();
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(2);
    await ownHand.getByRole('button', { name: 'Défausser' }).first().click();
    await expect(page.getByTestId(`card-game-discard-count-${deckId}`)).toContainText('2');
    await expect(page.getByTestId(`card-game-deck-count-${deckId}`)).toContainText('29');
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);

    // Le MJ replace les deux cartes de la défausse dans la pioche ;
    // l'historique de la carte jouée est conservé.
    await page.getByTestId(`card-game-shuffle-discard-${deckId}`).click();
    await expect(page.getByTestId(`card-game-discard-count-${deckId}`)).toContainText('0');
    await expect(page.getByTestId(`card-game-deck-count-${deckId}`)).toContainText('31');
    await expect(page.getByTestId(`card-game-recent-plays-${deckId}`).locator('li')).toHaveCount(1);
  });

  test('Topic : piocher puis jouer une carte avec création des posts', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_topic_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Topic ${suffix}`);
    const topicId = await createTopic(request, campaignId, mj.token, `Sujet CG ${suffix}`);

    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: true,
        mjHandPublic: false,
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    const deckId = putBody.game.decks[0].id;
    const deckName = putBody.game.decks[0].name;

    await setBrowserToken(page, mj.token);
    await page.goto(`/forum/${campaignId}/${topicId}`);

    // Le lanceur de dés est le premier onglet ; le deck est dans l'onglet suivant.
    await expect(page.getByTestId('topic-dice-tab')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#dice-formula')).toBeVisible();
    await expect(page.getByTestId('card-game-post-actions')).toHaveCount(0);
    await page.getByTestId(`topic-deck-tab-${deckId}`).click();
    const actions = page.getByTestId('card-game-post-actions');
    await expect(actions).toBeVisible({ timeout: 10000 });

    // Piocher dans le topic : un post générique est créé sans révéler la carte.
    await page.getByTestId('card-game-post-draw').click();
    await expect(page).toHaveURL(new RegExp(`/forum/${campaignId}/${topicId}/page/1`), {
      timeout: 10000,
    });
    await expect(page.locator('.post-content-container', { hasText: /a pioché une carte/i }).first()).toBeVisible({
      timeout: 10000,
    });
    await expect(page.locator('.post-content-container', { hasText: `Deck - ${deckName}` }).first()).toBeVisible();

    // La carte piochée est dans la main : la jouer depuis le topic publie
    // un second post qui révèle cette fois son identité.
    await page.getByTestId(`topic-deck-tab-${deckId}`).click();
    const cardSelector = page.getByTestId('card-game-post-card-selector');
    await expect(cardSelector.locator('button')).toHaveCount(1, { timeout: 10000 });
    await cardSelector.locator('button').first().click();
    await page.getByTestId('card-game-post-play').click();
    const playedPost = page.locator('.post-content-container', { hasText: /a joué la carte/i }).first();
    await expect(playedPost).toBeVisible({ timeout: 10000 });
    const playedPostImg = playedPost.locator('img').first();
    await expect(playedPostImg).toBeVisible({ timeout: 10000 });
    await expect
      .poll(
        async () =>
          playedPostImg.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
        { timeout: 10000 }
      )
      .toBeGreaterThan(0);
  });

  test('Visibilité des mains : privée par défaut, publique après réglage MJ', async ({
    page,
    request,
  }) => {
    await setCardGamesFeature(request, true);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_vis_mj_${suffix}`);
    const playerA = await registerUser(request, `e2e_cg_vis_a_${suffix}`);
    const playerB = await registerUser(request, `e2e_cg_vis_b_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Vis ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, playerA);
    await joinAndAccept(request, campaignId, mj.token, playerB);

    // Main des joueurs activée mais privée.
    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: false,
        mjHandEnabled: false,
        mjHandPublic: false,
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    const deckId = putBody.game.decks[0].id;

    // Le joueur A pioche une carte (via l'API du contrat).
    const drawResponse = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${playerA.token}` },
      data: { deckId },
    });
    expect(drawResponse.ok()).toBeTruthy();

    // Le joueur B ne voit ni la main privée ni un panneau de mains vide.
    await setBrowserToken(page, playerB.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-hands-${deckId}`)).toHaveCount(0);

    // Le MJ voit toutes les mains, y compris privée.
    await setBrowserToken(page, mj.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-hands-${deckId}`).getByText(playerA.user.username)).toBeVisible({
      timeout: 10000,
    });

    // Le MJ rend les mains des joueurs publiques (changement de réglages uniquement).
    const publicResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: true,
        playersHandPublic: true,
        mjHandEnabled: false,
        mjHandPublic: false,
      },
    });
    expect(publicResponse.ok()).toBeTruthy();

    // Le joueur B voit désormais la main du joueur A.
    await setBrowserToken(page, playerB.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-hands-${deckId}`).getByText(playerA.user.username)).toBeVisible({
      timeout: 10000,
    });
  });
});

test.describe('Jeu de cartes — decks multiples', () => {
  let adminToken: string;

  test.beforeAll(async ({ request }) => {
    const loginResponse = await request.post('/api/auth/login', {
      data: { username: 'admin', password: 'password' },
    });
    expect(loginResponse.ok()).toBeTruthy();
    adminToken = (await loginResponse.json()).token;
  });

  const enableFeature = async (request: APIRequestContext) => {
    const response = await request.put('/api/features/card-games', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { enabled: true },
    });
    expect(response.ok()).toBeTruthy();
  };

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      await request.put('/api/features/card-games', {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { enabled: false },
      });
    }
  });

  test('API et écran : plusieurs decks isolés et deck privé réservé aux joueurs autorisés', async ({ page, request }) => {
    await enableFeature(request);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_multi_mj_${suffix}`);
    const playerA = await registerUser(request, `e2e_cg_multi_a_${suffix}`);
    const playerB = await registerUser(request, `e2e_cg_multi_b_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Multi ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, playerA);
    await joinAndAccept(request, campaignId, mj.token, playerB);

    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        decks: [
          {
            name: 'Réserve publique',
            deckType: '32',
            handEnabled: true,
            playersHandPublic: false,
            mjHandPublic: false,
            isPrivate: false,
            allowedUserIds: [],
            discardEnabled: true,
          },
          {
            name: 'Réserve privée',
            deckType: '54',
            handEnabled: true,
            playersHandPublic: false,
            mjHandPublic: false,
            isPrivate: true,
            allowedUserIds: [playerA.user.id],
            discardEnabled: false,
          },
        ],
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    expect(putBody.game.decks).toHaveLength(2);
    const publicDeckId = putBody.game.decks[0].id;
    const privateDeckId = putBody.game.decks[1].id;
    expect(putBody.game.decks[1].settings.discardEnabled).toBe(false);
    expect(putBody.game.decks.map((deck: { name: string }) => deck.name)).toEqual(['Réserve publique', 'Réserve privée']);

    const playerBGet = await request.get(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${playerB.token}` },
    });
    expect(playerBGet.ok()).toBeTruthy();
    const playerBBody = await playerBGet.json();
    expect(playerBBody.game.decks.map((deck: { id: number }) => deck.id)).toEqual([publicDeckId]);

    const forbiddenDraw = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${playerB.token}` },
      data: { deckId: privateDeckId },
    });
    expect(forbiddenDraw.status()).toBe(403);

    const playerAGet = await request.get(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    const playerABody = await playerAGet.json();
    expect(playerABody.game.decks).toHaveLength(2);

    const privateDraw = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${playerA.token}` },
      data: { deckId: privateDeckId },
    });
    expect(privateDraw.ok()).toBeTruthy();
    const privateDrawBody = await privateDraw.json();
    expect(privateDrawBody.game.decks.find((deck: { id: number }) => deck.id === privateDeckId).deckCount).toBe(53);
    expect(privateDrawBody.game.decks.find((deck: { id: number }) => deck.id === publicDeckId).deckCount).toBe(32);

    const ambiguousDraw = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${playerA.token}` },
      data: {},
    });
    expect(ambiguousDraw.status()).toBe(400);

    // L'écran suit les mêmes ACL et présente un onglet Deck - Nom par deck accessible.
    await setBrowserToken(page, playerB.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId(`card-game-deck-tab-${publicDeckId}`)).toHaveText('Deck - Réserve publique', { timeout: 10000 });
    await expect(page.getByTestId(`card-game-deck-tab-${privateDeckId}`)).toHaveCount(0);
    await expect(page.getByTestId(`card-game-deck-panel-${publicDeckId}`)).toBeVisible();

    await setBrowserToken(page, playerA.token);
    await page.reload();
    await expect(page.getByTestId(`card-game-deck-tab-${publicDeckId}`)).toHaveText('Deck - Réserve publique', { timeout: 10000 });
    await expect(page.getByTestId(`card-game-deck-tab-${privateDeckId}`)).toHaveText('Deck - Réserve privée');
    await expect(page.getByTestId(`card-game-deck-panel-${publicDeckId}`)).toBeVisible();
    await expect(page.getByTestId(`card-game-deck-panel-${privateDeckId}`)).toHaveCount(0);

    await page.getByTestId(`card-game-draw-${publicDeckId}`).click();
    await expect(page.getByTestId(`card-game-deck-count-${publicDeckId}`)).toContainText('31');
    await page.getByTestId(`card-game-deck-tab-${privateDeckId}`).click();
    await expect(page.getByTestId(`card-game-deck-panel-${privateDeckId}`)).toBeVisible();
    await expect(page.getByTestId(`card-game-deck-panel-${publicDeckId}`)).toHaveCount(0);
    await expect(page.getByTestId(`card-game-deck-count-${privateDeckId}`)).toContainText('53');
    await page.getByTestId(`card-game-draw-${privateDeckId}`).click();
    await expect(page.getByTestId(`card-game-deck-count-${privateDeckId}`)).toContainText('52');
    await page.getByTestId(`card-game-deck-tab-${publicDeckId}`).click();
    await expect(page.getByTestId(`card-game-deck-count-${publicDeckId}`)).toContainText('31');
  });

  test('Compatibilité : un PUT legacy et un admin hors ACL ne dévoilent ni ne réinitialisent un deck privé', async ({ request }) => {
    await enableFeature(request);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_legacy_mj_${suffix}`);
    const player = await registerUser(request, `e2e_cg_legacy_pl_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Legacy Private ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, player);

    const multiResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        decks: [{
          deckType: '32',
          handEnabled: true,
          playersHandPublic: false,
          mjHandPublic: false,
          isPrivate: true,
          allowedUserIds: [player.user.id],
          discardEnabled: false,
        }],
      },
    });
    expect(multiResponse.ok()).toBeTruthy();

    const legacyResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        deckType: '32',
        playersHandEnabled: false,
        playersHandPublic: true,
        mjHandEnabled: false,
        mjHandPublic: true,
      },
    });
    expect(legacyResponse.ok()).toBeTruthy();
    const legacyBody = await legacyResponse.json();
    expect(legacyBody.game.settings.isPrivate).toBe(true);
    expect(legacyBody.game.settings.allowedUserIds).toEqual([player.user.id]);
    expect(legacyBody.game.settings.discardEnabled).toBe(false);
    expect(legacyBody.game.settings.handEnabled).toBe(false);
    expect(legacyBody.game.settings.playersHandEnabled).toBe(false);
    expect(legacyBody.game.settings.mjHandEnabled).toBe(false);

    const adminGet = await request.get(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminGet.ok()).toBeTruthy();
    expect((await adminGet.json()).game).toBeNull();

    const adminDelete = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { decks: [] },
    });
    expect(adminDelete.status()).toBe(403);

    const mjGet = await request.get(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    expect((await mjGet.json()).game.decks).toHaveLength(1);
  });

  test('Topic : dés puis onglets de tous les decks accessibles, y compris privé', async ({ page, request }) => {
    await enableFeature(request);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_tabs_mj_${suffix}`);
    const playerA = await registerUser(request, `e2e_cg_tabs_a_${suffix}`);
    const playerB = await registerUser(request, `e2e_cg_tabs_b_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Topic Tabs ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, playerA);
    await joinAndAccept(request, campaignId, mj.token, playerB);
    const topicId = await createTopic(request, campaignId, mj.token, `Sujet onglets ${suffix}`);

    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        decks: [
          {
            name: 'Réserve publique',
            deckType: '32',
            handEnabled: true,
            playersHandPublic: false,
            mjHandPublic: false,
            isPrivate: false,
            allowedUserIds: [],
            discardEnabled: true,
          },
          {
            name: 'Réserve privée',
            deckType: '54',
            handEnabled: true,
            playersHandPublic: false,
            mjHandPublic: false,
            isPrivate: true,
            allowedUserIds: [playerA.user.id],
            discardEnabled: true,
          },
        ],
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    const publicDeckId = putBody.game.decks[0].id;
    const privateDeckId = putBody.game.decks[1].id;

    await setBrowserToken(page, playerA.token);
    await page.goto(`/forum/${campaignId}/${topicId}`);
    const tabs = page.getByTestId('topic-game-tabs').getByRole('tab');
    await expect(tabs).toHaveCount(3, { timeout: 10000 });
    await expect(tabs.nth(0)).toHaveText('Lanceur de dé');
    await expect(tabs.nth(1)).toHaveText('Deck - Réserve publique');
    await expect(tabs.nth(2)).toHaveText('Deck - Réserve privée');
    await expect(page.locator('#dice-formula')).toBeVisible();
    await expect(page.getByTestId('card-game-post-actions')).toHaveCount(0);

    // Piocher dans le deck public.
    await page.getByTestId(`topic-deck-tab-${publicDeckId}`).click();
    await expect(page.getByTestId('card-game-post-actions')).toBeVisible();
    await page.getByTestId('card-game-post-draw').click();
    await expect(page).toHaveURL(new RegExp(`/forum/${campaignId}/${topicId}/page/1`), { timeout: 10000 });
    await expect(page.locator('.post-content-container', { hasText: 'Deck - Réserve publique' }).first()).toBeVisible({
      timeout: 10000,
    });

    // Piocher puis jouer dans le deck privé autorisé.
    await page.getByTestId(`topic-deck-tab-${privateDeckId}`).click();
    await page.getByTestId('card-game-post-draw').click();
    await expect(page).toHaveURL(new RegExp(`/forum/${campaignId}/${topicId}/page/1`), { timeout: 10000 });
    await expect(page.locator('.post-content-container', { hasText: 'Deck - Réserve privée' }).first()).toBeVisible({
      timeout: 10000,
    });

    await page.getByTestId(`topic-deck-tab-${privateDeckId}`).click();
    const cardSelector = page.getByTestId('card-game-post-card-selector');
    await expect(cardSelector.locator('button')).toHaveCount(1, { timeout: 10000 });
    await cardSelector.locator('button').first().click();
    await page.getByTestId('card-game-post-play').click();
    const playedPost = page.locator('.post-content-container', { hasText: /a joué la carte/i }).first();
    await expect(playedPost).toBeVisible({ timeout: 10000 });
    await expect(playedPost).toContainText('Deck - Réserve privée');

    // Le non-autorisé ne voit pas l'onglet privé, mais le post classique reste visible dans le topic.
    await setBrowserToken(page, playerB.token);
    await page.reload();
    await expect(page.getByTestId(`topic-deck-tab-${publicDeckId}`)).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`topic-deck-tab-${privateDeckId}`)).toHaveCount(0);
    await expect(page.getByTestId('topic-game-tabs').getByRole('tab')).toHaveCount(2);
    await expect(page.locator('.post-content-container', { hasText: 'Deck - Réserve privée' }).first()).toBeVisible();
  });

  test('Sans défausse : retour dans la pioche et aucune main vide affichée', async ({ page, request }) => {
    await enableFeature(request);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_nodiscard_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG NoDiscard ${suffix}`);

    const putResponse = await request.put(`/api/campaigns/${campaignId}/card-game`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        decks: [
          {
            deckType: 'custom',
            customCards: [
              { label: 'Carte A', imageUrl: 'https://example.com/a.png' },
              { label: 'Carte B', imageUrl: 'https://example.com/b.png' },
            ],
            handEnabled: true,
            playersHandPublic: false,
            mjHandPublic: false,
            isPrivate: false,
            allowedUserIds: [],
            discardEnabled: false,
          },
        ],
      },
    });
    expect(putResponse.ok()).toBeTruthy();
    const putBody = await putResponse.json();
    const deckId = putBody.game.decks[0].id;

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId(`card-game-own-hand-${deckId}`)).toHaveCount(0);
    await expect(page.getByText(/main vide/i)).toHaveCount(0);

    const drawResponse = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { deckId },
    });
    expect(drawResponse.ok()).toBeTruthy();
    const drawBody = await drawResponse.json();
    const drawnCardId = drawBody.card.id;
    expect(drawBody.game.decks[0].deckCount).toBe(1);
    expect(drawBody.game.decks[0].discardCount).toBe(0);

    await page.reload();
    const ownHand = page.getByTestId(`card-game-own-hand-${deckId}`);
    await expect(ownHand).toBeVisible({ timeout: 10000 });
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);

    const discardResponse = await request.post(`/api/campaigns/${campaignId}/card-game/discard`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { deckId, cardId: drawnCardId },
    });
    expect(discardResponse.ok()).toBeTruthy();
    const discardBody = await discardResponse.json();
    expect(discardBody.game.decks[0].deckCount).toBe(2);
    expect(discardBody.game.decks[0].discardCount).toBe(0);

    await page.reload();
    await expect(page.getByTestId(`card-game-own-hand-${deckId}`)).toHaveCount(0, { timeout: 10000 });

    const shuffleResponse = await request.post(`/api/campaigns/${campaignId}/card-game/shuffle-discard`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { deckId },
    });
    expect(shuffleResponse.status()).toBe(400);
  });

  test('Administration : ajouter deux decks, régler ACL et défausse puis recharger', async ({ page, request }) => {
    await enableFeature(request);
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const mj = await registerUser(request, `e2e_cg_config_mj_${suffix}`);
    const player = await registerUser(request, `e2e_cg_config_pl_${suffix}`);
    const campaignId = await createCampaign(request, mj.token, `E2E CG Config Multi ${suffix}`);
    await joinAndAccept(request, campaignId, mj.token, player);

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/edit`);
    const tabs = page.getByTestId('campaign-form-tabs-scroll');
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();

    await page.getByTestId('card-game-add-deck').click();
    await page.getByTestId('card-game-add-deck').click();
    await expect(page.getByTestId('card-game-deck-0')).toBeVisible();
    await expect(page.getByTestId('card-game-deck-1')).toBeVisible();

    await page.getByTestId('card-game-deck-name-0').fill('Réserve principale');
    await page.getByTestId('card-game-deck-name-1').fill('Réserve secrète');
    await page.getByTestId('card-game-deck-type-0').selectOption('32');
    await page.getByTestId('card-game-deck-type-1').selectOption('54');
    await page.getByTestId('card-game-hand-enabled-0').check();
    await expect(page.getByTestId('card-game-discard-enabled-1')).toBeChecked();
    await page.getByTestId('card-game-discard-enabled-1').uncheck();
    await page.getByTestId('card-game-private-1').check();
    await page.getByTestId(`card-game-allowed-user-1-${player.user.id}`).check();
    await page.getByTestId('card-game-save').click();
    await expect(page.getByTestId('card-game-config-success')).toBeVisible({ timeout: 10000 });

    await page.reload();
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();
    await expect(page.getByTestId('card-game-deck-name-0')).toHaveValue('Réserve principale', { timeout: 10000 });
    await expect(page.getByTestId('card-game-deck-name-1')).toHaveValue('Réserve secrète');
    await expect(page.getByTestId('card-game-deck-type-0')).toHaveValue('32');
    await expect(page.getByTestId('card-game-deck-type-1')).toHaveValue('54');
    await expect(page.getByTestId('card-game-hand-enabled-0')).toBeChecked();
    await expect(page.getByTestId('card-game-discard-enabled-1')).not.toBeChecked();
    await expect(page.getByTestId('card-game-private-1')).toBeChecked();
    await expect(page.getByTestId(`card-game-allowed-user-1-${player.user.id}`)).toBeChecked();
  });
});
