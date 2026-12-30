import { test, expect, APIRequestContext, Page } from '@playwright/test';

interface AuthResponse {
  token: string;
  user: { id: number; username: string; profil: number };
}

interface FeedbackTag {
  id: number;
  name: string;
  isQuickAccess: boolean;
}

interface Feedback {
  id: number;
  title: string;
  description: string;
  status: 'nouveau' | 'planifie' | 'rejete' | 'cloture';
  tags: FeedbackTag[];
  votesCount: number;
  hasVoted: boolean;
}

interface FeedbackComment {
  id: number;
  feedbackId: number;
  content: string;
  createdAt: string;
  authorId: number;
  authorUsername: string;
}

async function loginViaApi(request: APIRequestContext, username: string): Promise<AuthResponse> {
  const response = await request.post('/api/auth/login', {
    data: { username, password: 'password' },
  });
  if (!response.ok()) {
    throw new Error(`Échec du login ${username} (${response.status()}): ${await response.text()}`);
  }
  return response.json();
}

async function authenticatePage(page: Page, token: string): Promise<void> {
  await page.addInitScript((value: string) => {
    localStorage.setItem('jdroll_token', value);
  }, token);
}

async function createViaApi(
  request: APIRequestContext,
  token: string,
  title: string,
  description: string,
  tags: string[]
): Promise<Feedback> {
  const response = await request.post('/api/feedback', {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, description, tags },
  });
  if (response.status() !== 201) {
    throw new Error(`Échec de création Feedback (${response.status()}): ${await response.text()}`);
  }
  return (await response.json()).feedback;
}

async function setStatusViaApi(
  request: APIRequestContext,
  token: string,
  id: number,
  status: Feedback['status']
): Promise<void> {
  const response = await request.patch(`/api/feedback/${id}/status`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { status },
  });
  expect(response.status()).toBe(200);
}

async function listViaApi(request: APIRequestContext, token: string, search: string): Promise<Feedback[]> {
  const response = await request.get(`/api/feedback?search=${encodeURIComponent(search)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).feedbacks;
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
}

test.describe.configure({ mode: 'serial' });

test.describe('Feedback', () => {
  test('la page et les API sont authentifiées et le menu desktop/mobile est réservé aux membres', async ({ page, request }) => {
    expect((await request.get('/api/feedback')).status()).toBe(401);
    expect((await request.post('/api/feedback', { data: {} })).status()).toBe(401);

    await page.goto('/feedback');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByTestId('feedback-nav-desktop')).toHaveCount(0);

    const user = await loginViaApi(request, 'testuser');
    await authenticatePage(page, user.token);
    await page.goto('/');

    const desktopLink = page.getByTestId('feedback-nav-desktop');
    await expect(desktopLink).toBeVisible();
    await desktopLink.click();
    await expect(page).toHaveURL('/feedback');
    await expect(page.getByTestId('feedback-page')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByTestId('feedback-nav-mobile')).toBeVisible();
  });

  test('un membre crée un feedback HTML avec tags rapides et personnalisés, puis le retrouve', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const title = `Feedback création ${suffix}`;
    const customTag = `E2E-${suffix}`;
    const user = await loginViaApi(request, 'testuser');
    await authenticatePage(page, user.token);

    await page.goto('/feedback/new');
    await expect(page.getByTestId('feedback-form')).toBeVisible();
    await page.getByTestId('feedback-title-input').fill(title);

    await page.getByTitle('Afficher le code source HTML').click();
    await page.getByPlaceholder('Code HTML brut...').fill(
      `<p>Description <strong>riche</strong> ${suffix}</p>` +
      `<script>window.feedbackXss = true</script>` +
      `<img src="/files/feedback-e2e.png" alt="Illustration" onerror="window.feedbackXss = true">`
    );

    const quickTags = page.getByTestId('feedback-quick-tags');
    await expect(quickTags.getByRole('button', { name: 'Bugs', exact: true })).toBeVisible();
    await expect(quickTags.getByRole('button', { name: 'Fonctionnalité', exact: true })).toBeVisible();
    await expect(quickTags.getByRole('button', { name: 'Petite demande', exact: true })).toBeVisible();
    await expect(quickTags.getByRole('button', { name: 'Bugs', exact: true })).toHaveCSS('color', 'rgb(185, 28, 28)');
    await expect(quickTags.getByRole('button', { name: 'Fonctionnalité', exact: true })).toHaveCSS('color', 'rgb(29, 78, 216)');
    await quickTags.getByRole('button', { name: 'Bugs', exact: true }).click();

    await page.getByTestId('feedback-tag-input').fill(customTag);
    await page.getByTestId('feedback-add-tag-button').click();
    await expect(page.getByTestId('feedback-selected-tags')).toContainText(customTag);
    await page.getByTestId('feedback-submit-button').click();

    await expect(page).toHaveURL('/feedback');
    const card = page.getByTestId('feedback-list').locator('article').filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Nouveau');
    await expect(card).toContainText('Bugs');
    await expect(card).toContainText(customTag);
    await expect(card).toContainText(`Description riche ${suffix}`);
    await expect(card.locator('strong')).toHaveCount(0);
    await expect(card.locator('img')).toHaveCount(0);
    await expect(page.locator('[data-testid^="feedback-edit-"]')).toHaveCount(0);
    await expect(page.locator('select[data-testid^="feedback-status-"]')).toHaveCount(0);
    await expect(page.getByTestId('feedback-quick-tags-manager-toggle')).toHaveCount(0);

    await card.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(/\/feedback\/\d+$/);
    const detail = page.getByTestId('feedback-detail-page');
    await expect(detail).toBeVisible();
    await expect(detail.locator('strong', { hasText: 'riche' })).toBeVisible();
    await expect(detail.locator('script')).toHaveCount(0);
    await expect(detail.locator('img')).not.toHaveAttribute('onerror', /./);

    const feedbacks = await listViaApi(request, user.token, suffix);
    const created = feedbacks.find((feedback) => feedback.title === title);
    expect(created).toBeTruthy();
    expect(created!.status).toBe('nouveau');
    expect(created!.description).toContain('<strong>riche</strong>');
    expect(created!.description).not.toMatch(/<script|onerror/i);
    expect(created!.tags.map((tag) => tag.name)).toEqual(expect.arrayContaining(['Bugs', customTag]));
    expect(created!.votesCount).toBe(0);
  });

  test('recherche par mots-clés/tags, tri récent/votes et vote unique persistent', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const olderTitle = `Ancien ${suffix}`;
    const recentTitle = `Récent ${suffix}`;
    const olderTag = `TagA-${suffix}`;
    const recentTag = `TagB-${suffix}`;
    const user = await loginViaApi(request, 'testuser');
    const admin = await loginViaApi(request, 'admin');
    const secondUser = await loginViaApi(request, 'joueur2');

    const older = await createViaApi(request, user.token, olderTitle, '<p>Ancienne description</p>', [olderTag]);
    const recent = await createViaApi(request, user.token, recentTitle, '<p>Description récente</p>', [recentTag]);
    for (const token of [admin.token, secondUser.token]) {
      const response = await request.post(`/api/feedback/${older.id}/vote`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(response.status()).toBe(200);
    }

    await authenticatePage(page, user.token);
    await page.goto(`/feedback?search=${encodeURIComponent(suffix)}`);
    const list = page.getByTestId('feedback-list');
    await expect(list.locator('article')).toHaveCount(2);
    let texts = await list.locator('article').allTextContents();
    expect(texts[0]).toContain(recentTitle);
    expect(texts[1]).toContain(olderTitle);

    await page.getByTestId('feedback-search-input').fill(olderTag);
    await page.getByTestId('feedback-search-submit').click();
    await expect(list.locator('article')).toHaveCount(1);
    await expect(list.locator('article')).toContainText(olderTitle);

    await page.getByTestId('feedback-search-input').fill(suffix);
    await page.getByTestId('feedback-search-submit').click();
    await expect(list.locator('article')).toHaveCount(2);
    const tagFilters = page.getByTestId('feedback-tag-filters');
    await tagFilters.getByRole('button', { name: olderTag, exact: true }).click();
    await expect(list.locator('article')).toHaveCount(1);
    await expect(list.locator('article')).toContainText(olderTitle);
    await tagFilters.getByRole('button', { name: olderTag, exact: true }).click();
    await expect(list.locator('article')).toHaveCount(2);

    await page.getByTestId('feedback-sort').selectOption('votes');
    await expect(list.locator('article')).toHaveCount(2);
    await expect(list.locator('article').first()).toContainText(olderTitle);
    await expect(list.locator('article').nth(1)).toContainText(recentTitle);

    const voteButton = page.getByTestId(`feedback-vote-${older.id}`);
    await voteButton.click();
    await expect(page.getByTestId(`feedback-vote-count-${older.id}`)).toHaveText('3');
    await expect(voteButton).toBeDisabled();
    await expect(voteButton).toHaveAttribute('aria-pressed', 'true');

    const duplicate = await request.post(`/api/feedback/${older.id}/vote`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(duplicate.status()).toBe(409);
    const afterVote = await listViaApi(request, user.token, suffix);
    expect(afterVote.find((feedback) => feedback.id === older.id)!.votesCount).toBe(3);
    expect(afterVote.find((feedback) => feedback.id === recent.id)!.votesCount).toBe(0);

    await page.reload();
    await expect(page.getByTestId(`feedback-vote-count-${older.id}`)).toHaveText('3');
    await expect(page.getByTestId(`feedback-vote-${older.id}`)).toBeDisabled();
  });

  test('un admin modère le contenu, le statut et les tags rapides; un membre non admin reçoit 403', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const initialTitle = `Feedback initial ${suffix}`;
    const updatedTitle = `Feedback modéré ${suffix}`;
    const initialTag = `Moderation-${suffix}`;
    const adminTag = `Admin-${suffix}`;
    const user = await loginViaApi(request, 'testuser');
    const admin = await loginViaApi(request, 'admin');
    const created = await createViaApi(request, user.token, initialTitle, '<p>Version initiale</p>', [initialTag]);

    const forbiddenUpdate = await request.put(`/api/feedback/${created.id}`, {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { title: 'Interdit', description: '<p>Interdit</p>', tags: [initialTag] },
    });
    const forbiddenStatus = await request.patch(`/api/feedback/${created.id}/status`, {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { status: 'rejete' },
    });
    const forbiddenTags = await request.put('/api/feedback/tags/quick-access', {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { tagIds: [1] },
    });
    expect(forbiddenUpdate.status()).toBe(403);
    expect(forbiddenStatus.status()).toBe(403);
    expect(forbiddenTags.status()).toBe(403);

    const tagsResponse = await request.get('/api/feedback/tags', {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    const initialTags: FeedbackTag[] = (await tagsResponse.json()).tags;
    const initialQuickIds = initialTags.filter((tag) => tag.isQuickAccess).map((tag) => tag.id);

    try {
      await authenticatePage(page, admin.token);
      await page.goto(`/feedback?search=${encodeURIComponent(suffix)}`);
      await page.getByTestId(`feedback-edit-${created.id}`).click();
      await expect(page).toHaveURL(`/feedback/${created.id}/edit`);
      await page.getByTestId('feedback-title-input').fill(updatedTitle);
      await page.getByTitle('Afficher le code source HTML').click();
      await page.getByPlaceholder('Code HTML brut...').fill('<p>Version <em>modérée</em> par admin</p>');
      await page.getByTestId('feedback-tag-input').fill(adminTag);
      await page.getByTestId('feedback-add-tag-button').click();
      await page.getByTestId('feedback-submit-button').click();

      await expect(page).toHaveURL('/feedback');
      const card = page.getByTestId(`feedback-item-${created.id}`);
      await expect(card).toContainText(updatedTitle);
      await expect(card.locator('em')).toHaveCount(0);

      await page.getByTestId(`feedback-status-${created.id}`).selectOption('planifie');
      await expect(card).toContainText('Planifié');
      const afterStatus = await listViaApi(request, admin.token, suffix);
      expect(afterStatus.find((feedback) => feedback.id === created.id)!.status).toBe('planifie');

      await card.getByRole('link', { name: updatedTitle, exact: true }).click();
      await expect(page.getByTestId('feedback-detail-page').locator('em', { hasText: 'modérée' })).toBeVisible();
      await page.goto(`/feedback?search=${encodeURIComponent(suffix)}`);

      await page.getByTestId('feedback-quick-tags-manager-toggle').click();
      const manager = page.getByTestId('feedback-quick-tags-manager');
      await manager.getByLabel(adminTag, { exact: true }).check();
      await page.getByTestId('feedback-quick-tags-save').click();
      await expect(manager).not.toBeVisible();

      await page.goto('/feedback/new');
      await expect(page.getByTestId('feedback-quick-tags').getByRole('button', { name: adminTag, exact: true })).toBeVisible();
    } finally {
      await request.put('/api/feedback/tags/quick-access', {
        headers: { Authorization: `Bearer ${admin.token}` },
        data: { tagIds: initialQuickIds },
      });
    }
  });

  test('les feedbacks clôturés sont masqués par défaut et le bouton permet de les afficher', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const admin = await loginViaApi(request, 'admin');
    const active = await createViaApi(request, admin.token, `Actif ${suffix}`, '<p>Actif</p>', ['Bugs']);
    const closed = await createViaApi(request, admin.token, `Clôturé ${suffix}`, '<p>Clôturé</p>', ['Bugs']);
    await setStatusViaApi(request, admin.token, closed.id, 'cloture');
    await authenticatePage(page, admin.token);

    await page.goto(`/feedback?search=${encodeURIComponent(suffix)}`);
    const activeCard = page.getByTestId(`feedback-item-${active.id}`);
    const closedCard = page.getByTestId(`feedback-item-${closed.id}`);
    await expect(activeCard).toBeVisible();
    await expect(closedCard).toHaveCount(0);

    const toggle = page.getByTestId('feedback-toggle-closed');
    await expect(toggle).toHaveText('Voir les clôturés');
    await toggle.click();
    await expect(closedCard).toBeVisible();
    await expect(activeCard).toBeVisible();
    await expect(closedCard).toContainText(/Cl[oô]turé/);
    await expect(toggle).toHaveText('Masquer les clôturés');

    await toggle.click();
    await expect(closedCard).toHaveCount(0);
    await expect(activeCard).toBeVisible();
  });

  test('les cartes ont une bordure de statut et les tags Bugs et Fonctionnalités sont colorés', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const admin = await loginViaApi(request, 'admin');
    const rejected = await createViaApi(request, admin.token, `Rejeté ${suffix}`, '<p>Rejeté</p>', ['Bugs']);
    const planned = await createViaApi(request, admin.token, `Planifié ${suffix}`, '<p>Planifié</p>', ['Fonctionnalité']);
    const closed = await createViaApi(request, admin.token, `Clôturé couleur ${suffix}`, '<p>Clôturé</p>', ['Fonctionnalités']);
    await setStatusViaApi(request, admin.token, rejected.id, 'rejete');
    await setStatusViaApi(request, admin.token, planned.id, 'planifie');
    await setStatusViaApi(request, admin.token, closed.id, 'cloture');
    await authenticatePage(page, admin.token);

    await page.goto(`/feedback?search=${encodeURIComponent(suffix)}&includeClosed=true`);
    const rejectedCard = page.getByTestId(`feedback-item-${rejected.id}`);
    const plannedCard = page.getByTestId(`feedback-item-${planned.id}`);
    const closedCard = page.getByTestId(`feedback-item-${closed.id}`);
    await expect(rejectedCard).toHaveCSS('border-left-color', 'rgb(239, 68, 68)');
    await expect(plannedCard).toHaveCSS('border-left-color', 'rgb(34, 197, 94)');
    await expect(closedCard).toHaveCSS('border-left-color', 'rgb(0, 0, 0)');
    await expect(rejectedCard.getByRole('button', { name: 'Bugs', exact: true })).toHaveCSS('color', 'rgb(185, 28, 28)');
    await expect(plannedCard.getByRole('button', { name: 'Fonctionnalité', exact: true })).toHaveCSS('color', 'rgb(29, 78, 216)');
    await expect(closedCard.getByRole('button', { name: 'Fonctionnalités', exact: true })).toHaveCSS('color', 'rgb(29, 78, 216)');

    const tagFilters = page.getByTestId('feedback-tag-filters');
    await expect(tagFilters.getByRole('button', { name: 'Bugs', exact: true })).toHaveCSS('color', 'rgb(185, 28, 28)');
    await expect(tagFilters.getByRole('button', { name: 'Fonctionnalité', exact: true })).toHaveCSS('color', 'rgb(29, 78, 216)');
    await expect(tagFilters.getByRole('button', { name: 'Fonctionnalités', exact: true })).toHaveCSS('color', 'rgb(29, 78, 216)');
  });

  test('un membre voit le contenu complet en détail et poste des commentaires HTML dans l’ordre chronologique', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const user = await loginViaApi(request, 'testuser');
    const admin = await loginViaApi(request, 'admin');
    const created = await createViaApi(
      request,
      user.token,
      `Feedback détail ${suffix}`,
      `<p>Contenu complet <strong>détail</strong> ${suffix}</p><p>Second paragraphe intégral</p>`,
      ['Bugs']
    );

    const anonymous = await request.post(`/api/feedback/${created.id}/comments`, {
      data: { content: '<p>Anonyme</p>' },
    });
    expect(anonymous.status()).toBe(401);

    await authenticatePage(page, user.token);
    await page.goto(`/feedback/${created.id}`);
    const detail = page.getByTestId('feedback-detail-page');
    await expect(detail).toBeVisible();
    await expect(detail.locator('strong', { hasText: 'détail' })).toBeVisible();
    await expect(detail).toContainText('Second paragraphe intégral');
    await expect(page.getByTestId('feedback-comments-empty')).toBeVisible();

    await page.getByTitle('Afficher le code source HTML').click();
    await page.getByPlaceholder('Code HTML brut...').fill(
      `<p>Premier <strong>commentaire</strong> ${suffix}</p><script>window.commentXss = true</script>`
    );
    await page.getByTestId('feedback-comment-submit').click();

    const commentsList = page.getByTestId('feedback-comments-list');
    const firstComment = commentsList.locator('article').filter({ hasText: suffix });
    await expect(firstComment).toBeVisible();
    await expect(firstComment.locator('strong', { hasText: 'commentaire' })).toBeVisible();
    await expect(firstComment.locator('script')).toHaveCount(0);

    const listResponse = await request.get(`/api/feedback/${created.id}/comments`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(listResponse.status()).toBe(200);
    const comments: FeedbackComment[] = (await listResponse.json()).comments;
    expect(comments).toHaveLength(1);
    expect(comments[0].authorId).toBe(user.user.id);
    expect(comments[0].content).toContain('<strong>commentaire</strong>');
    expect(comments[0].content).not.toMatch(/<script/i);

    const secondResponse = await request.post(`/api/feedback/${created.id}/comments`, {
      headers: { Authorization: `Bearer ${admin.token}` },
      data: { content: `<p>Réponse admin ${suffix}</p>` },
    });
    expect(secondResponse.status()).toBe(201);

    await page.reload();
    await expect(commentsList.locator('article')).toHaveCount(2);
    const texts = await commentsList.locator('article').allTextContents();
    expect(texts[0]).toContain('Premier commentaire');
    expect(texts[1]).toContain('Réponse admin');
    await expect(page.getByTestId('feedback-comments-title')).toContainText('2');
  });

  test('le gestionnaire des tags rapides attend le chargement initial des tags', async ({ page, request }) => {
    const admin = await loginViaApi(request, 'admin');
    await authenticatePage(page, admin.token);
    await page.route('**/api/feedback/tags?*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.continue();
    });

    await page.goto('/feedback');
    const toggle = page.getByTestId('feedback-quick-tags-manager-toggle');
    await expect(toggle).toBeVisible();
    expect(await toggle.isDisabled()).toBe(true);
    await expect(toggle).toBeEnabled({ timeout: 10000 });
    await toggle.click();
    await expect(page.getByTestId('feedback-quick-tags-manager')).toBeVisible();
    await expect(page.getByTestId('feedback-quick-tags-manager').locator('input[type="checkbox"]').first()).toBeVisible();
  });

  test('un vote terminé recharge la liste avec les filtres les plus récents', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const admin = await loginViaApi(request, 'admin');
    const user = await loginViaApi(request, 'testuser');
    const older = await createViaApi(request, admin.token, `Ancien course ${suffix}`, '<p>Ancien</p>', ['Bugs']);
    const recent = await createViaApi(request, admin.token, `Récent course ${suffix}`, '<p>Récent</p>', ['Bugs']);
    await authenticatePage(page, user.token);

    await page.route(`**/api/feedback/${older.id}/vote`, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto(`/feedback?search=${encodeURIComponent(suffix)}`);
    const voteButton = page.getByTestId(`feedback-vote-${older.id}`);
    await expect(voteButton).toBeVisible();

    let voteFinished = false;
    const voteResponsePromise = page.waitForResponse((response) =>
      response.url().includes(`/api/feedback/${older.id}/vote`) && response.request().method() === 'POST'
    );
    const mutationReloadPromise = page.waitForResponse((response) =>
      voteFinished && response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/feedback'
    );
    const filteredResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && url.pathname === '/api/feedback' && url.searchParams.get('search') === recent.title;
    });

    await voteButton.click();
    await page.getByTestId('feedback-search-input').fill(recent.title);
    await page.getByTestId('feedback-search-submit').click();
    await filteredResponsePromise;
    await voteResponsePromise;
    voteFinished = true;
    await mutationReloadPromise;

    const list = page.getByTestId('feedback-list');
    await expect(list.locator('article')).toHaveCount(1);
    await expect(list.locator('article')).toContainText(recent.title);
    await expect(page.getByTestId('feedback-search-input')).toHaveValue(recent.title);
  });

  test('une ancienne réponse de vote n’écrase pas un statut modifié plus récemment', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const admin = await loginViaApi(request, 'admin');
    const created = await createViaApi(request, admin.token, `Course détail ${suffix}`, '<p>Détail</p>', ['Bugs']);
    await authenticatePage(page, admin.token);

    let voteServerDone = false;
    await page.route(`**/api/feedback/${created.id}/vote`, async (route) => {
      const response = await route.fetch();
      voteServerDone = true;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.fulfill({ response });
    });

    await page.goto(`/feedback/${created.id}`);
    const voteResponsePromise = page.waitForResponse((response) =>
      response.url().includes(`/api/feedback/${created.id}/vote`) && response.request().method() === 'POST'
    );
    await page.getByTestId(`feedback-vote-${created.id}`).click();
    await expect.poll(() => voteServerDone).toBe(true);

    const statusSelect = page.getByTestId(`feedback-status-${created.id}`);
    const statusResponsePromise = page.waitForResponse((response) =>
      response.url().includes(`/api/feedback/${created.id}/status`) && response.request().method() === 'PATCH'
    );
    await statusSelect.selectOption('planifie');
    await statusResponsePromise;
    await expect(statusSelect).toHaveValue('planifie');

    await voteResponsePromise;
    await expect(statusSelect).toHaveValue('planifie');
    await expect(page.getByTestId(`feedback-status-label-${created.id}`)).toHaveText('Planifié');
  });

  test('la saisie HTML caractère par caractère reste intacte dans le formulaire et les commentaires', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const user = await loginViaApi(request, 'testuser');
    await authenticatePage(page, user.token);

    await page.goto('/feedback/new');
    await page.getByTitle('Afficher le code source HTML').click();
    const feedbackSource = page.getByPlaceholder('Code HTML brut...');
    const feedbackHtml = '<p>Texte <strong>gras</strong></p>';
    await feedbackSource.pressSequentially(feedbackHtml, { delay: 5 });
    await expect(feedbackSource).toHaveValue(feedbackHtml);

    const created = await createViaApi(request, user.token, `Saisie source ${suffix}`, '<p>Détail</p>', ['Bugs']);
    await page.goto(`/feedback/${created.id}`);
    await page.getByTitle('Afficher le code source HTML').click();
    const commentSource = page.getByPlaceholder('Code HTML brut...');
    const commentHtml = '<p>Commentaire <em>riche</em></p>';
    await commentSource.pressSequentially(commentHtml, { delay: 5 });
    await expect(commentSource).toHaveValue(commentHtml);
  });

  test('les balises forum sont masquées dans les éditeurs Feedback et refusées par les API', async ({ page, request }) => {
    const suffix = uniqueSuffix();
    const user = await loginViaApi(request, 'testuser');
    await authenticatePage(page, user.token);

    await page.goto('/feedback/new');
    for (const title of [/Message privé/, /Texte masqué/, /Lien vers un PNJ/, /Lien vers une Carte/]) {
      await expect(page.getByTitle(title)).toHaveCount(0);
    }

    const privateFeedback = await request.post('/api/feedback', {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { title: `Privé ${suffix}`, description: '[private=admin]Secret[/private]', tags: ['Bugs'] },
    });
    expect(privateFeedback.status()).toBe(400);

    const created = await createViaApi(request, user.token, `Sans balises forum ${suffix}`, '<p>Contenu</p>', ['Bugs']);
    await page.goto(`/feedback/${created.id}`);
    for (const title of [/Message privé/, /Texte masqué/, /Lien vers un PNJ/, /Lien vers une Carte/]) {
      await expect(page.getByTitle(title)).toHaveCount(0);
    }
    const privateComment = await request.post(`/api/feedback/${created.id}/comments`, {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { content: '[private=admin]Secret[/private]' },
    });
    expect(privateComment.status()).toBe(400);
  });
});
