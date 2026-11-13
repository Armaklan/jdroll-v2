import { test, expect, Page } from '@playwright/test';
import { execSync } from 'child_process';
import { LoginPage } from '../page-objects/LoginPage';

/**
 * Configuration de campagne par un administrateur (profil 2) :
 * un administrateur voit le bouton « Configurer » sur toutes les parties
 * (même celles dont il n'est pas le MJ) et peut consulter puis modifier
 * la configuration de la campagne.
 *
 * Un joueur standard qui n'est pas le MJ ne voit pas le bouton.
 *
 * Données seedees directement en base (docker jdroll-mysql), nettoyées après.
 */

const runId = Date.now();
const MJ_USER = `e2ecfgmj${runId}`;
const ADMIN_USER = `e2ecfgadmin${runId}`;
const PLAYER_USER = `e2ecfgplayer${runId}`;
const PASSWORD = 'password';
const CAMPAIGN_NAME = `E2E Config Admin ${runId}`;
const RENAMED_CAMPAIGN = `E2E Config Admin Renommée ${runId}`;


let playerCampaignId: number;

function execSql(sql: string): void {
  execSync('docker exec -i jdroll-mysql mysql --default-character-set=utf8mb4 -uroot -proot jdroll', {
    input: sql,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}

function querySql(sql: string): string {
  return execSync('docker exec -i jdroll-mysql mysql --default-character-set=utf8mb4 -uroot -proot jdroll -N -B', {
    input: sql,
  })
    .toString()
    .trim();
}

function seed(): void {
  execSql(`
    INSERT INTO user (username, password, mail, description, titre, profil) VALUES
      ('${MJ_USER}', MD5('${PASSWORD}'), '${MJ_USER}@example.com', '', '', 0),
      ('${ADMIN_USER}', MD5('${PASSWORD}'), '${ADMIN_USER}@example.com', '', '', 2),
      ('${PLAYER_USER}', MD5('${PASSWORD}'), '${PLAYER_USER}@example.com', '', '', 0);

    SET @mj_id = (SELECT id FROM user WHERE username = '${MJ_USER}');

    INSERT INTO campagne (mj_id, nb_joueurs, nb_joueurs_actuel, name, banniere, systeme, univers, description, statut, is_recrutement_open)
    VALUES (@mj_id, 5, 0, '${CAMPAIGN_NAME}', '', 'Test', 'Test', '<p>Campagne de test e2e config admin</p>', 0, 0);

    SET @camp_id = (SELECT id FROM campagne WHERE name = '${CAMPAIGN_NAME}');

    INSERT INTO campagne_config (campagne_id, template, sidebar_text, link_sidebar_color, template_html, template_img, template_fields, widgets, width)
    VALUES (@camp_id, '', '', '#333333', NULL, NULL, NULL, '[]', '800px');
  `);

  playerCampaignId = Number(querySql(`SELECT id FROM campagne WHERE name = '${CAMPAIGN_NAME}'`));
}

function cleanup(): void {
  execSql(`
    DELETE FROM campagne_config WHERE campagne_id IN (SELECT id FROM campagne WHERE name LIKE 'E2E Config Admin%${runId}');
    DELETE FROM campagne WHERE name LIKE 'E2E Config Admin%${runId}';
    DELETE FROM user WHERE username IN ('${MJ_USER}', '${ADMIN_USER}', '${PLAYER_USER}');
  `);
}

function campaignCard(page: Page) {
  return page.locator('div.grid > a').filter({ hasText: CAMPAIGN_NAME }).first();
}

function campaignNameInput(page: Page) {
  return page.getByPlaceholder(/La Malédiction de Strahd/i);
}

test.describe.serial('Configuration de campagne par un administrateur (profil 2)', () => {
  let loginPage: LoginPage;

  test.beforeAll(() => {
    seed();
  });

  test.afterAll(() => {
    cleanup();
  });

  test.beforeEach(async ({ page }) => {
    loginPage = new LoginPage(page);
  });

  async function loginAs(page: Page, username: string): Promise<void> {
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await loginPage.navigate();
    await loginPage.login(username, PASSWORD);
  }

  test('un joueur standard non MJ ne voit pas le bouton Configurer', async ({ page }) => {
    await loginAs(page, PLAYER_USER);
    await page.goto('/join-campaign?filter=all');

    const card = campaignCard(page);
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card.getByRole('button', { name: 'Configurer' })).toHaveCount(0);
  });

  test('l’administrateur voit le bouton Configurer sur une partie d’un autre MJ et peut consulter sa configuration', async ({ page }) => {
    await loginAs(page, ADMIN_USER);
    await page.goto('/join-campaign?filter=all');

    const card = campaignCard(page);
    await expect(card).toBeVisible({ timeout: 15000 });

    const configureButton = card.getByRole('button', { name: 'Configurer' });
    await expect(configureButton).toBeVisible();
    await configureButton.click();

    await page.waitForURL(new RegExp(`/campaigns/${playerCampaignId}/edit`), { timeout: 15000 });

    // La configuration est consultable : pas de message d'erreur et nom pré-rempli
    await expect(
      page.getByText("Vous n'êtes pas autorisé à modifier la configuration de cette campagne.")
    ).toHaveCount(0);
    await expect(campaignNameInput(page)).toHaveValue(CAMPAIGN_NAME, { timeout: 15000 });
  });

  test('l’administrateur modifie la configuration de la campagne', async ({ page }) => {
    await loginAs(page, ADMIN_USER);
    await page.goto(`/campaigns/${playerCampaignId}/edit`);

    await expect(campaignNameInput(page)).toHaveValue(CAMPAIGN_NAME, { timeout: 15000 });

    await campaignNameInput(page).fill(RENAMED_CAMPAIGN);
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).first().click();

    await page.waitForURL(new RegExp(`/forum/${playerCampaignId}`), { timeout: 15000 });

    // La modification est bien persistée en base
    const dbName = querySql(`SELECT name FROM campagne WHERE id = ${playerCampaignId}`);
    expect(dbName).toBe(RENAMED_CAMPAIGN);

    // Le bouton Configurer est également accessible depuis l'en-tête du forum
    await expect(page.getByRole('link', { name: 'Configurer' })).toBeVisible({ timeout: 15000 });
  });

  test('un joueur standard non MJ ne peut pas modifier la configuration (API)', async ({ page }) => {
    await loginAs(page, PLAYER_USER);
    await page.goto(`/campaigns/${playerCampaignId}/edit`);

    await expect(
      page.getByText("Vous n'êtes pas autorisé à modifier la configuration de cette campagne.")
    ).toBeVisible({ timeout: 15000 });
  });
});
