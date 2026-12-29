import { test, expect, APIRequestContext, Page } from '@playwright/test';

/**
 * Export PDF/EPUB d'un fil de discussion :
 * 1. Les boutons d'export sont visibles sur la page d'un sujet
 * 2. L'API retourne un PDF valide (content-type + magic bytes %PDF)
 * 3. L'API retourne un EPUB valide (content-type + archive ZIP)
 * 4. Le clic sur le bouton déclenche le téléchargement du fichier
 * 5. Un sujet privé interdit l'export aux utilisateurs non autorisés
 */

interface AuthResponse {
  token: string;
  user: { id: number; username: string };
}

async function registerUser(request: APIRequestContext, username: string, password: string): Promise<AuthResponse> {
  const response = await request.post('/api/auth/register', {
    data: {
      username,
      mail: `${username.toLowerCase()}@example.com`,
      password,
      website: '',
      elapsedMs: 10000,
    },
  });
  if (!response.ok()) {
    const body = await response.text();
    throw new Error(`Échec de l'inscription de ${username} (${response.status()}): ${body}`);
  }
  return response.json();
}

async function setBrowserToken(page: Page, token: string): Promise<void> {
  await page.goto('/');
  await page.evaluate((t) => {
    localStorage.setItem('jdroll_token', t);
  }, token);
}

test.describe('Export PDF/EPUB d un sujet', () => {
  test('les boutons export sont visibles et les fichiers générés sont valides', async ({ page, request }) => {
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const password = 'Password123';
    const mj = await registerUser(request, `e2e_export_mj_${suffix}`, password);

    // Création de la campagne par le MJ
    const createCampaignResponse = await request.post('/api/campaigns', {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        name: `Campagne export ${suffix}`,
        systeme: 'D&D 5e',
        univers: 'Test',
        description: 'Campagne de test export',
        nbJoueurs: 4,
      },
    });
    expect(createCampaignResponse.ok()).toBeTruthy();
    const { campaign } = await createCampaignResponse.json();

    // Le MJ crée une section puis un sujet avec des messages
    const createSectionResponse = await request.post(`/api/campaigns/${campaign.id}/sections`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { title: `Section export ${suffix}` },
    });
    expect(createSectionResponse.ok()).toBeTruthy();
    const { section } = await createSectionResponse.json();

    const createTopicResponse = await request.post(`/api/sections/${section.id}/topics`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        title: `Sujet export ${suffix}`,
        firstPostContent: '<p>Bienvenue dans le fil de test <strong>export</strong> !</p>',
      },
    });
    expect(createTopicResponse.ok()).toBeTruthy();
    const { topic } = await createTopicResponse.json();

    // Ajouter un second message
    const postResponse = await request.post(`/api/topics/${topic.id}/posts`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { content: '<p>Deuxième message du fil.</p>' },
    });
    expect(postResponse.status()).toBe(201);

    // --- API : export PDF ---
    const pdfResponse = await request.get(`/api/topics/${topic.id}/export?format=pdf`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    expect(pdfResponse.ok()).toBeTruthy();
    expect(pdfResponse.headers()['content-type']).toContain('application/pdf');
    expect(pdfResponse.headers()['content-disposition']).toContain('.pdf');
    const pdfBuffer = await pdfResponse.body();
    // Un PDF commence par %PDF-
    expect(pdfBuffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdfBuffer.length).toBeGreaterThan(500);

    // --- API : export EPUB ---
    const epubResponse = await request.get(`/api/topics/${topic.id}/export?format=epub`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    expect(epubResponse.ok()).toBeTruthy();
    expect(epubResponse.headers()['content-type']).toContain('application/epub+zip');
    expect(epubResponse.headers()['content-disposition']).toContain('.epub');
    const epubBuffer = await epubResponse.body();
    // Une archive ZIP commence par PK
    expect(epubBuffer.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(epubBuffer.length).toBeGreaterThan(200);

    // --- API : format invalide rejeté ---
    const invalidFormatResponse = await request.get(`/api/topics/${topic.id}/export?format=docx`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    expect(invalidFormatResponse.status()).toBe(400);

    // --- API : sujet inexistant -> 404 ---
    const notFoundResponse = await request.get(`/api/topics/999999999/export?format=pdf`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    expect(notFoundResponse.status()).toBe(404);

    // --- UI : le bouton Export est visible, les options sont dans un sous-menu ---
    await setBrowserToken(page, mj.token);
    await page.goto(`/topics/${topic.id}`);

    const exportMenuButton = page.getByTestId('export-menu-button');
    await expect(exportMenuButton).toBeVisible({ timeout: 10000 });

    // Le sous-menu est fermé par défaut : les options ne sont pas visibles
    await expect(page.getByTestId('export-pdf-button')).not.toBeVisible();
    await expect(page.getByTestId('export-epub-button')).not.toBeVisible();

    // Ouvrir le sous-menu
    await exportMenuButton.click();
    await expect(page.getByTestId('export-pdf-button')).toBeVisible();
    await expect(page.getByTestId('export-epub-button')).toBeVisible();

    // --- UI : le clic sur PDF déclenche le téléchargement ---
    const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
    await page.getByTestId('export-pdf-button').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.pdf');
    expect(download.suggestedFilename()).toContain('topic');

    // --- UI : le clic sur EPUB déclenche le téléchargement ---
    // Le sous-menu s'est refermé après le clic PDF : le rouvrir
    await exportMenuButton.click();
    await expect(page.getByTestId('export-epub-button')).toBeVisible();
    const epubDownloadPromise = page.waitForEvent('download', { timeout: 15000 });
    await page.getByTestId('export-epub-button').click();
    const epubDownload = await epubDownloadPromise;
    expect(epubDownload.suggestedFilename()).toContain('.epub');
  });

  test('un sujet privé interdit l export aux utilisateurs non autorisés', async ({ page, request }) => {
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    const password = 'Password123';
    const mj = await registerUser(request, `e2e_exportpriv_mj_${suffix}`, password);
    const outsider = await registerUser(request, `e2e_exportpriv_out_${suffix}`, password);

    // Création de la campagne par le MJ
    const createCampaignResponse = await request.post('/api/campaigns', {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        name: `Campagne export privé ${suffix}`,
        systeme: 'D&D 5e',
        univers: 'Test',
        description: 'Campagne de test export privé',
        nbJoueurs: 4,
      },
    });
    expect(createCampaignResponse.ok()).toBeTruthy();
    const { campaign } = await createCampaignResponse.json();

    const createSectionResponse = await request.post(`/api/campaigns/${campaign.id}/sections`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: { title: `Section privée ${suffix}` },
    });
    expect(createSectionResponse.ok()).toBeTruthy();
    const { section } = await createSectionResponse.json();

    // Sujet privé (isPrivate = 1) sans utilisateurs autorisés supplémentaires
    const createTopicResponse = await request.post(`/api/sections/${section.id}/topics`, {
      headers: { Authorization: `Bearer ${mj.token}` },
      data: {
        title: `Sujet privé export ${suffix}`,
        isPrivate: 1,
        firstPostContent: '<p>Contenu secret.</p>',
      },
    });
    expect(createTopicResponse.ok()).toBeTruthy();
    const { topic } = await createTopicResponse.json();

    // L'étranger ne peut pas exporter le sujet privé -> 403
    const forbiddenResponse = await request.get(`/api/topics/${topic.id}/export?format=pdf`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    expect(forbiddenResponse.status()).toBe(403);

    // Le MJ peut exporter le sujet privé -> 200
    const mjExportResponse = await request.get(`/api/topics/${topic.id}/export?format=pdf`, {
      headers: { Authorization: `Bearer ${mj.token}` },
    });
    expect(mjExportResponse.ok()).toBeTruthy();
    expect(mjExportResponse.headers()['content-type']).toContain('application/pdf');
  });
});
