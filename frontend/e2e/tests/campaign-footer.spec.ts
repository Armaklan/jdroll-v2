import { test, expect } from '@playwright/test';
import { execSync } from 'child_process';
import { LoginPage } from '../page-objects/LoginPage';

/**
 * Footer de campagne :
 * - les pages de l'espace campagne (forum, sujets, galerie de personnages,
 *   notes, cartes) affichent en bas de page un footer avec les mêmes
 *   boutons de navigation que la barre d'actions du header de campagne ;
 * - le footer permet de naviguer entre les espaces de la campagne.
 *
 * Données seedées directement en base (docker jdroll-mysql), nettoyées après.
 */

const runId = Date.now();
const MJ_USER = `e2efootermj${runId}`;
const PASSWORD = 'password';
const CAMPAIGN_NAME = `E2E Footer Campagne ${runId}`;

let mjId: number;
let campaignId: number;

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
    INSERT INTO user (username, password, mail, description, titre) VALUES
      ('${MJ_USER}', MD5('${PASSWORD}'), '${MJ_USER}@example.com', '', '');

    SET @mj_id = (SELECT id FROM user WHERE username = '${MJ_USER}');

    INSERT INTO campagne (mj_id, nb_joueurs, nb_joueurs_actuel, name, banniere, systeme, univers, description, statut, is_recrutement_open)
    VALUES (@mj_id, 5, 0, '${CAMPAIGN_NAME}', '', 'Test', 'Test', '<p>Campagne de test footer</p>', 0, 1);

    SET @camp_id = (SELECT id FROM campagne WHERE name = '${CAMPAIGN_NAME}');

    INSERT INTO campagne_config (campagne_id, template, sidebar_text, link_sidebar_color, template_html, template_img, template_fields, widgets, width)
    VALUES (@camp_id, '', '', '#333333', NULL, NULL, NULL, '[]', '800px');

    INSERT INTO sections (campagne_id, title, ordre, default_collapse, banniere)
    VALUES (@camp_id, 'Section footer', 1, 0, '');
  `);

  mjId = Number(querySql(`SELECT id FROM user WHERE username = '${MJ_USER}'`));
  campaignId = Number(querySql(`SELECT id FROM campagne WHERE name = '${CAMPAIGN_NAME}'`));
}

function cleanup(): void {
  execSql(`
    DELETE FROM topics WHERE section_id IN (SELECT id FROM sections WHERE campagne_id = ${campaignId});
    DELETE FROM sections WHERE campagne_id = ${campaignId};
    DELETE FROM campagne_config WHERE campagne_id = ${campaignId};
    DELETE FROM campagne_participant WHERE campagne_id = ${campaignId};
    DELETE FROM campagne WHERE id = ${campaignId};
    DELETE FROM user WHERE id = ${mjId};
  `);
}

test.describe.serial('Footer de campagne', () => {
  let loginPage: LoginPage;

  test.beforeAll(() => {
    seed();
  });

  test.afterAll(() => {
    cleanup();
  });

  test.beforeEach(async ({ page }) => {
    loginPage = new LoginPage(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await loginPage.navigate();
    await loginPage.login(MJ_USER, PASSWORD);
  });

  test("le forum de campagne affiche le footer avec les mêmes boutons que le header", async ({
    page,
  }) => {
    await page.goto(`/forum/${campaignId}`);

    const footer = page.getByTestId('campaign-footer');
    await expect(footer).toBeVisible({ timeout: 15000 });

    // Le footer reprend les mêmes actions de navigation que le header
    await expect(footer.getByText('Forum de la campagne')).toBeVisible();
    await expect(
      footer.getByRole('link', { name: 'Galerie de personnages' })
    ).toHaveAttribute('href', `/campaigns/${campaignId}/characters`);
    await expect(footer.getByRole('link', { name: 'Note' })).toHaveAttribute(
      'href',
      `/campaigns/${campaignId}/notes`
    );
    await expect(footer.getByRole('link', { name: 'Cartes' })).toHaveAttribute(
      'href',
      `/campaigns/${campaignId}/cartes`
    );
    await expect(footer.getByText('Tour à dé')).toBeVisible();
  });

  test('le footer permet de naviguer entre les espaces de la campagne', async ({ page }) => {
    // Depuis la galerie de personnages
    await page.goto(`/campaigns/${campaignId}/characters`);
    const footer = page.getByTestId('campaign-footer');
    await expect(footer).toBeVisible({ timeout: 15000 });

    await footer.getByRole('link', { name: 'Forum de la campagne' }).click();
    await expect(page).toHaveURL(new RegExp(`/forum/${campaignId}$`));

    // Depuis le forum vers les cartes
    await page.goto(`/forum/${campaignId}`);
    await expect(footer).toBeVisible({ timeout: 15000 });
    await footer.getByRole('link', { name: 'Cartes' }).click();
    await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}/cartes$`));

    // Le footer est présent sur la page des cartes et propose le retour forum
    await expect(footer.getByRole('link', { name: 'Forum de la campagne' })).toBeVisible({
      timeout: 15000,
    });
  });
});
