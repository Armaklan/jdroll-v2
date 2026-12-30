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
    // Avertissement expérimental visible
    await expect(config.getByText(WARNING)).toBeVisible();

    // Configurer un jeu de 32 cartes avec main des joueurs activée
    await page.getByTestId('card-game-deck-type').selectOption('32');

    // Visibilité TOTALEMENT masquée tant que « Avec main » n'est pas coché
    await expect(page.getByTestId('card-game-players-visibility')).toHaveCount(0);
    await expect(page.getByTestId('card-game-mj-visibility')).toHaveCount(0);

    await page.getByTestId('card-game-players-hand-enabled').check();

    // Visibilité visible après cochage, « Privée » sélectionnée par défaut
    await expect(page.getByTestId('card-game-players-visibility')).toBeVisible();
    await expect(page.getByTestId('card-game-players-hand-public-private')).toBeChecked();
    await expect(page.getByTestId('card-game-players-hand-public')).not.toBeChecked();
    // La ligne MJ reste masquée (Avec main MJ non coché)
    await expect(page.getByTestId('card-game-mj-visibility')).toHaveCount(0);

    // Choisir « Publique » puis sauvegarder
    await page.getByTestId('card-game-players-hand-public').check();

    // Le bouton de sauvegarde ne soumet pas le formulaire campagne englobant
    await page.getByTestId('card-game-save').click();
    await expect(page.getByTestId('card-game-config-success')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}/edit`));

    // Persistance : recharger et retrouver la configuration ET le choix de visibilité
    await page.reload();
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();
    await expect(page.getByTestId('card-game-deck-type')).toHaveValue('32', { timeout: 10000 });
    await expect(page.getByTestId('card-game-players-hand-enabled')).toBeChecked();
    await expect(page.getByTestId('card-game-players-visibility')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-players-hand-public')).toBeChecked();
    await expect(page.getByTestId('card-game-players-hand-public-private')).not.toBeChecked();
    await expect(page.getByTestId('card-game-mj-visibility')).toHaveCount(0);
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

    await page.getByTestId('card-game-deck-type').selectOption('custom');
    await page.getByTestId('card-game-add-custom-card').click();
    await page.getByTestId('card-game-custom-label-0').fill('As personnalisé');
    await page.getByTestId('card-game-custom-file-0').setInputFiles({
      name: 'as.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await expect(page.getByTestId('card-game-custom-image-0')).toHaveValue(/^\/files\/\d+\//, {
      timeout: 10000,
    });

    await page.getByTestId('card-game-add-custom-card').click();
    await page.getByTestId('card-game-custom-label-1').fill('Carte web');
    await page.getByTestId('card-game-custom-image-1').fill('https://example.com/carte.png');
    await page.getByTestId('card-game-mj-hand-enabled').check();
    await page.getByTestId('card-game-save').click();
    await expect(page.getByTestId('card-game-config-success')).toBeVisible({ timeout: 10000 });

    // Les deux cartes, dont le chemin relatif issu de l'upload, sont persistées.
    await page.reload();
    await expect(tabs).toBeVisible({ timeout: 10000 });
    await tabs.getByRole('button', { name: /Jeu de cartes/i }).click();
    await expect(page.getByTestId('card-game-deck-type')).toHaveValue('custom');
    await expect(page.getByTestId('card-game-custom-label-0')).toHaveValue('As personnalisé');
    await expect(page.getByTestId('card-game-custom-image-0')).toHaveValue(/^\/files\/\d+\//);
    await expect(page.getByTestId('card-game-custom-label-1')).toHaveValue('Carte web');
    await expect(page.getByTestId('card-game-custom-image-1')).toHaveValue('https://example.com/carte.png');

    const drawResponse = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {},
    });
    expect(drawResponse.ok()).toBeTruthy();
    const drawBody = await drawResponse.json();
    expect(['As personnalisé', 'Carte web']).toContain(drawBody.card.label);
    expect(drawBody.game.deckCount).toBe(1);
    expect(drawBody.game.customCards).toHaveLength(2);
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

    // Surtout : AUCUN formulaire de sauvegarde (pas de bouton Sauvegarder actif
    // avec deckChoice='none' qui pourrait supprimer le jeu existant)
    await expect(page.getByTestId('card-game-save')).toHaveCount(0);
    await expect(page.getByTestId('card-game-deck-type')).toHaveCount(0);

    // Réessayer après rétablissement du backend : le formulaire réapparaît
    await page.unroute(`**/api/campaigns/${campaignId}/card-game`);
    await page.getByTestId('card-game-retry').click();
    await expect(page.getByTestId('card-game-deck-type')).toBeVisible({ timeout: 10000 });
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

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);

    const gamePage = page.getByTestId('card-game-page');
    await expect(gamePage).toBeVisible({ timeout: 10000 });
    // Avertissement expérimental visible sur la page de jeu
    await expect(gamePage.getByText(WARNING)).toBeVisible();

    // Compteurs : pioche de 32 cartes, défausse vide
    await expect(page.getByTestId('card-game-deck-count')).toContainText('32');
    await expect(page.getByTestId('card-game-discard-count')).toContainText('0');

    // Une main active est visible même vide ; elle reste masquée si désactivée.
    const ownHand = page.getByTestId('card-game-own-hand');
    await expect(ownHand).toBeVisible({ timeout: 10000 });
    await expect(ownHand).toContainText('Votre main est vide');

    // Piocher : la carte arrive dans la main propre, la pioche diminue
    await page.getByTestId('card-game-draw').click();
    await expect(ownHand).toBeVisible({ timeout: 10000 });
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1, {
      timeout: 10000,
    });
    await expect(page.getByTestId('card-game-deck-count')).toContainText('31');

    // Les cartes standard sont servies par le backend avec une imageUrl
    // /api/card-images/<id> : la tuile affiche une balise img dont le SVG se charge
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
    await expect(page.getByTestId('card-game-own-hand')).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByTestId('card-game-hands').getByText(player.user.username)
    ).toBeVisible({ timeout: 10000 });

    // Chez le joueur : sa propre main est visible
    await setBrowserToken(page, player.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-own-hand')).toBeVisible({ timeout: 10000 });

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
    await expect(page.getByTestId('card-game-own-hand')).toHaveCount(0, { timeout: 10000 });
    await expect(
      page.getByTestId('card-game-hands').getByText(player.user.username)
    ).toHaveCount(0);

    // Chez le joueur : plus de main propre
    await setBrowserToken(page, player.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-own-hand')).toHaveCount(0, { timeout: 10000 });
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

    await setBrowserToken(page, mj.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });

    const drawButton = page.getByTestId('card-game-draw');
    const ownHand = page.getByTestId('card-game-own-hand');
    await drawButton.click();
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);
    await drawButton.click();
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(2);
    await expect(page.getByTestId('card-game-deck-count')).toContainText('30');

    // Jouer une carte de sa main : défausse + historique, sans toucher à la pioche
    await ownHand.getByRole('button', { name: 'Jouer' }).first().click();
    await expect(page.getByTestId('card-game-discard-count')).toContainText('1');
    await expect(page.getByTestId('card-game-deck-count')).toContainText('30');
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);
    await expect(page.getByTestId('card-game-recent-plays').locator('li')).toHaveCount(1);

    // Piocher puis défausser une seconde carte
    await drawButton.click();
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(2);
    await ownHand.getByRole('button', { name: 'Défausser' }).first().click();
    await expect(page.getByTestId('card-game-discard-count')).toContainText('2');
    await expect(page.getByTestId('card-game-deck-count')).toContainText('29');
    await expect(ownHand.locator('[data-testid^="card-game-card-"]')).toHaveCount(1);

    // Le MJ replace les deux cartes de la défausse dans la pioche ;
    // l'historique de la carte jouée est conservé.
    await page.getByTestId('card-game-shuffle-discard').click();
    await expect(page.getByTestId('card-game-discard-count')).toContainText('0');
    await expect(page.getByTestId('card-game-deck-count')).toContainText('31');
    await expect(page.getByTestId('card-game-recent-plays').locator('li')).toHaveCount(1);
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

    await setBrowserToken(page, mj.token);
    await page.goto(`/forum/${campaignId}/${topicId}`);

    // Le bloc d'actions du jeu de cartes est au même niveau que le bloc de dés
    const actions = page.getByTestId('card-game-post-actions');
    await expect(actions).toBeVisible({ timeout: 10000 });

    // Piocher dans le topic : un post générique est créé sans révéler la carte
    await page.getByTestId('card-game-post-draw').click();
    await expect(page).toHaveURL(new RegExp(`/forum/${campaignId}/${topicId}/page/1`), {
      timeout: 10000,
    });
    await expect(page.locator('.post-content-container', { hasText: /a pioché une carte/i }).first()).toBeVisible({
      timeout: 10000,
    });

    // La carte piochée est dans la main : la jouer depuis le topic publie
    // un second post qui révèle cette fois son identité.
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

    // Main des joueurs activée mais privée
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

    // Le joueur A pioche une carte (via l'API du contrat)
    const drawResponse = await request.post(`/api/campaigns/${campaignId}/card-game/draw`, {
      headers: { Authorization: `Bearer ${playerA.token}` },
      data: {},
    });
    expect(drawResponse.ok()).toBeTruthy();

    // Le joueur B ne voit pas la main privée du joueur A
    await setBrowserToken(page, playerB.token);
    await page.goto(`/campaigns/${campaignId}/card-game`);
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    const handsPanel = page.getByTestId('card-game-hands');
    await expect(handsPanel).toBeVisible();
    await expect(handsPanel.getByText(playerA.user.username)).toHaveCount(0);

    // Le MJ voit toutes les mains, y compris privée
    await setBrowserToken(page, mj.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-hands').getByText(playerA.user.username)).toBeVisible({
      timeout: 10000,
    });

    // Le MJ rend les mains des joueurs publiques (changement de réglages uniquement)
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

    // Le joueur B voit désormais la main du joueur A
    await setBrowserToken(page, playerB.token);
    await page.reload();
    await expect(page.getByTestId('card-game-page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('card-game-hands').getByText(playerA.user.username)).toBeVisible({
      timeout: 10000,
    });
  });
});
