import { test, expect, Page } from '@playwright/test';
import { execSync } from 'child_process';
import { RegisterPage } from '../page-objects/RegisterPage';
import { SettingsPage } from '../page-objects/SettingsPage';

/**
 * Correcteur grammatical (feature flip grammar-checker) :
 * - desactive par defaut : le bouton du correcteur n'apparait pas dans la barre
 *   d'outils du Wysiwyg et aucune verification n'est declenchee ;
 * - active : le bouton du correcteur apparait dans la barre d'outils.
 *
 * La page Settings (onglet Profil) est utilisee car sa description utilise
 * le WysiwygEditor. Le feature flip est manipule en base puis restaure.
 */

function execSql(sql: string): void {
  execSync('docker exec -i jdroll-mysql mysql -ujdroll -pjdroll jdroll', {
    input: sql,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}

function querySql(sql: string): string {
  return execSync('docker exec -i jdroll-mysql mysql -ujdroll -pjdroll jdroll -N -B', {
    input: sql,
  })
    .toString()
    .trim();
}

const GRAMMAR_BUTTON = 'button[title*="correcteur grammatical" i]';

let originalFlagEnabled = 0;

test.describe('Correcteur grammatical (feature flip grammar-checker)', () => {
  test.beforeAll(() => {
    originalFlagEnabled = Number(
      querySql(`SELECT enabled FROM feature_flip WHERE name = 'grammar-checker'`) || '0'
    );
    execSql(`UPDATE feature_flip SET enabled = 0 WHERE name = 'grammar-checker'`);
  });

  test.afterAll(() => {
    execSql(
      `UPDATE feature_flip SET enabled = ${originalFlagEnabled} WHERE name = 'grammar-checker'`
    );
  });

  test('desactive : le bouton du correcteur est absent de la barre d\'outils', async ({ page }) => {
    const registerPage = new RegisterPage(page);
    const username = `e2e_grammar_off_${Date.now()}`;
    await registerPage.navigate();
    await registerPage.register(username, `${username}@example.com`, 'password123');

    const settingsPage = new SettingsPage(page);
    await settingsPage.navigate();
    await settingsPage.switchToProfileTab();

    await expect(settingsPage.wysiwygToolbar).toBeVisible();
    await expect(page.locator(GRAMMAR_BUTTON)).toHaveCount(0);
  });

  test('active : le bouton du correcteur est present dans la barre d\'outils', async ({ page }) => {
    execSql(`UPDATE feature_flip SET enabled = 1 WHERE name = 'grammar-checker'`);

    const registerPage = new RegisterPage(page);
    const username = `e2e_grammar_on_${Date.now()}`;
    await registerPage.navigate();
    await registerPage.register(username, `${username}@example.com`, 'password123');

    const settingsPage = new SettingsPage(page);
    await settingsPage.navigate();
    await settingsPage.switchToProfileTab();

    await expect(settingsPage.wysiwygToolbar).toBeVisible();
    await expect(page.locator(GRAMMAR_BUTTON).first()).toBeVisible();
  });

  test('conserve les suggestions pendant une nouvelle vérification', async ({ page }) => {
    execSql(`UPDATE feature_flip SET enabled = 1 WHERE name = 'grammar-checker'`);
    const registerPage = new RegisterPage(page);
    const username = `e2e_grammar_chain_${Date.now()}`;
    await registerPage.navigate();
    await registerPage.register(username, `${username}@example.com`, 'password123');

    let notifySecondRequest: (() => void) | undefined;
    const secondRequestStarted = new Promise<void>((resolve) => {
      notifySecondRequest = resolve;
    });
    let releaseSecondRequest: (() => void) | undefined;
    const secondRequestGate = new Promise<void>((resolve) => {
      releaseSecondRequest = resolve;
    });

    await page.route('**/api/grammar/check', async (route) => {
      const text = route.request().postDataJSON().text as string;
      if (text.includes('monde') && text.includes('mauvais') && !text.includes('tout le monde')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            matches: [
              {
                offset: text.indexOf('monde'),
                length: 5,
                message: 'Première correction',
                shortMessage: 'Correction',
                replacements: ['tout le monde'],
                ruleId: 'E2E_FIRST',
                category: 'Orthographe',
              },
              {
                offset: text.indexOf('mauvais'),
                length: 7,
                message: 'Seconde correction',
                shortMessage: 'Correction',
                replacements: ['bon'],
                ruleId: 'E2E_SECOND',
                category: 'Orthographe',
              },
            ],
          }),
        });
        return;
      }

      if (text.includes('tout le monde') && text.includes('mauvais')) {
        notifySecondRequest?.();
        await secondRequestGate;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ matches: [] }),
      });
    });

    const settingsPage = new SettingsPage(page);
    await settingsPage.navigate();
    await settingsPage.switchToProfileTab();
    const input = settingsPage.wysiwygEditor;
    await input.fill('Bonjour monde mauvais');

    const errors = page.locator('.wysiwyg-grammar-box');
    await expect(errors).toHaveCount(2, { timeout: 10000 });
    await errors.first().click();
    await page.locator('.wysiwyg-grammar-popover').getByRole('button', { name: 'tout le monde' }).click();
    await expect(input).toContainText('Bonjour tout le monde mauvais');

    try {
      await secondRequestStarted;
      const remainingError = page.locator('.wysiwyg-grammar-box').first();
      await expect(remainingError).toBeVisible();
      await remainingError.click();
      const secondReplacement = page.locator('.wysiwyg-grammar-popover').getByRole('button', { name: 'bon', exact: true });
      await expect(secondReplacement).toBeVisible();
      await secondReplacement.click();
      await expect(input).toContainText('Bonjour tout le monde bon');
    } finally {
      releaseSecondRequest?.();
    }
  });
});
