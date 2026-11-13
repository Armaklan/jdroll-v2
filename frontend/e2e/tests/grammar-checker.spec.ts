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
});
