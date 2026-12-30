import { test, expect, APIRequestContext, Page, Locator } from '@playwright/test';
import { execSync } from 'child_process';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGP4z8DAgMAAH+8D/STLRHYAAAAASUVORK5CYII=';

test.describe.configure({ mode: 'serial' });

function execSql(sql: string): void {
  execSync('docker exec -i jdroll-mysql mysql -ujdroll -pjdroll jdroll', {
    input: sql,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}

function querySql(sql: string): string {
  return execSync('docker exec -i jdroll-mysql mysql -ujdroll -pjdroll jdroll -N -B', {
    input: sql,
  }).toString().trim();
}

function setFeature(name: string, enabled: boolean): void {
  execSql(
    `INSERT INTO feature_flip (name, description, enabled)
     SELECT '${name}', 'Test E2E ${name}', ${enabled ? 1 : 0}
     WHERE NOT EXISTS (SELECT 1 FROM feature_flip WHERE name = '${name}');
     UPDATE feature_flip SET enabled = ${enabled ? 1 : 0} WHERE name = '${name}';`
  );
}

interface TestUser {
  token: string;
  userId: number;
  username: string;
}

interface TopicContext extends TestUser {
  campaignId: number;
  topicId: number;
}

async function registerUser(request: APIRequestContext, prefix: string): Promise<TestUser> {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 10000).toString(36)}`;
  const username = `${prefix}_${suffix}`;
  const response = await request.post('/api/auth/register', {
    data: {
      username,
      mail: `${username}@example.com`,
      password: 'Password123!',
      website: '',
      elapsedMs: 10000,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const body = await response.json();
  return { token: body.token, userId: body.user.id, username };
}

async function createTopic(request: APIRequestContext, user: TestUser): Promise<TopicContext> {
  const campaignResponse = await request.post('/api/campaigns', {
    headers: { Authorization: `Bearer ${user.token}` },
    data: {
      name: `Campagne Markdown ${user.username}`,
      systeme: 'D&D 5e',
      univers: 'Test',
      description: 'Test éditeur Markdown',
      nbJoueurs: 4,
    },
  });
  expect(campaignResponse.ok(), await campaignResponse.text()).toBeTruthy();
  const { campaign } = await campaignResponse.json();

  const sectionResponse = await request.post(`/api/campaigns/${campaign.id}/sections`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: { title: 'Section Markdown' },
  });
  expect(sectionResponse.ok(), await sectionResponse.text()).toBeTruthy();
  const { section } = await sectionResponse.json();

  const topicResponse = await request.post(`/api/sections/${section.id}/topics`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: {
      title: `Sujet Markdown ${user.username}`,
      isPrivate: 2,
      firstPostContent: '<p>Message initial HTML</p>',
    },
  });
  expect(topicResponse.ok(), await topicResponse.text()).toBeTruthy();
  const { topic } = await topicResponse.json();

  return { ...user, campaignId: campaign.id, topicId: topic.id };
}

async function openTopic(page: Page, context: TopicContext): Promise<void> {
  await page.addInitScript((token) => localStorage.setItem('jdroll_token', token), context.token);
  await page.goto(`/forum/${context.campaignId}/${context.topicId}`);
  await expect(page.getByText('Message initial HTML').first()).toBeVisible();
}

async function setDefaultEditor(request: APIRequestContext, user: TestUser, mode: 'wysiwyg' | 'markdown'): Promise<void> {
  const response = await request.put('/api/auth/profile', {
    headers: { Authorization: `Bearer ${user.token}` },
    data: { defaultEditor: mode },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

/** Tape de vraies touches : les input rules Markdown doivent transformer le DOM inline. */
async function typeBlocks(page: Page, input: Locator, blocks: string[]): Promise<void> {
  await input.click();
  for (let index = 0; index < blocks.length; index++) {
    if (index > 0) {
      const previous = blocks[index - 1];
      if (/^\[(?:private|hide)(?:=|\])/.test(previous)) {
        await page.keyboard.press('Control+Enter');
      } else {
        await page.keyboard.press('Enter');
      }
    }
    if (blocks[index]) await page.keyboard.type(blocks[index]);
  }
}

async function pasteTinyImage(page: Page): Promise<void> {
  await page.evaluate((base64) => {
    const target = document.querySelector('[data-testid="editor-markdown-input"]');
    if (!target) throw new Error('Zone Markdown inline introuvable');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'image-colle.png', { type: 'image/png' }));
    target.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: transfer,
      bubbles: true,
      cancelable: true,
    }));
  }, TINY_PNG_BASE64);
}

let originalMarkdownFlag: number | null = null;
let originalGrammarFlag: number | null = null;

test.beforeAll(() => {
  const markdown = querySql(`SELECT enabled FROM feature_flip WHERE name = 'markdown-editor'`);
  const grammar = querySql(`SELECT enabled FROM feature_flip WHERE name = 'grammar-checker'`);
  originalMarkdownFlag = markdown === '' ? null : Number(markdown);
  originalGrammarFlag = grammar === '' ? null : Number(grammar);
});

test.beforeEach(() => {
  setFeature('markdown-editor', true);
  setFeature('grammar-checker', false);
});

test.afterAll(() => {
  if (originalMarkdownFlag === null) {
    execSql(`DELETE FROM feature_flip WHERE name = 'markdown-editor'`);
  } else {
    setFeature('markdown-editor', originalMarkdownFlag === 1);
  }
  if (originalGrammarFlag === null) {
    execSql(`DELETE FROM feature_flip WHERE name = 'grammar-checker'`);
  } else {
    setFeature('grammar-checker', originalGrammarFlag === 1);
  }
});

test('feature flag désactivé : le WYSIWYG reste le seul mode de saisie', async ({ page, request }) => {
  setFeature('markdown-editor', false);
  const context = await createTopic(request, await registerUser(request, 'e2e_md_off'));
  await openTopic(page, context);

  await expect(page.locator('div[contenteditable="true"]').last()).toBeVisible();
  await expect(page.getByTestId('editor-mode-switch')).toHaveCount(0);
  await expect(page.getByTestId('editor-markdown-input')).toHaveCount(0);
});

test('le mode par défaut est configurable dans le profil et appliqué aux posts', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_profile');
  const context = await createTopic(request, user);
  await page.addInitScript((token) => localStorage.setItem('jdroll_token', token), user.token);
  await page.goto('/settings');

  const selector = page.getByTestId('profile-default-editor');
  await expect(selector).toBeVisible();
  await expect(selector.locator('option[value="wysiwyg"]')).toHaveText('Classique (mise en forme visuelle)');
  await expect(selector.locator('option[value="markdown"]')).toHaveText('Tiptap (raccourcis Markdown, HTML enregistré)');
  await expect(selector).toHaveValue('wysiwyg');
  await selector.selectOption('markdown');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await expect(page.getByText('Profil mis à jour avec succès !')).toBeVisible();

  await page.reload();
  await expect(page.getByTestId('profile-default-editor')).toHaveValue('markdown');
  const meResponse = await request.get('/api/auth/me', {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  expect((await meResponse.json()).user.defaultEditor).toBe('markdown');

  await page.goto(`/forum/${context.campaignId}/${context.topicId}`);
  await expect(page.getByTestId('editor-markdown-input')).toBeVisible();
  await expect(page.getByTestId('editor-markdown-input')).toHaveAttribute('contenteditable', 'true');
  await expect(page.getByTestId('editor-mode-wysiwyg')).toHaveText('Classique');
  await expect(page.getByTestId('editor-mode-markdown')).toHaveText('Tiptap');
  await expect(page.getByTestId('editor-mode-markdown')).toHaveAttribute('aria-pressed', 'true');
});

test('Tiptap formate directement dans la zone de saisie sans second panel', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_inline');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await openTopic(page, context);

  const input = page.getByTestId('editor-markdown-input');
  await expect(input).toHaveAttribute('contenteditable', 'true');
  await expect(page.getByTestId('markdown-live-preview')).toHaveCount(0);

  await typeBlocks(page, input, [
    '# Titre inline',
    '**gras** !!dialogue!! §§§trois§§§',
  ]);

  await expect(input.locator('h1')).toHaveText('Titre inline');
  await expect(input.locator('strong')).toHaveText('gras');
  await expect(input.locator('span.dialogue')).toHaveText('dialogue');
  await expect(input.locator('span.rp3')).toHaveText('trois');
  await expect(input).not.toContainText('**gras**');
  await expect(input).not.toContainText('!!dialogue!!');
  await expect(input).not.toContainText('§§§trois§§§');
});

test('enregistre le HTML final dans l’API au lieu du source Markdown', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_html_storage');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await openTopic(page, context);

  const input = page.getByTestId('editor-markdown-input');
  await typeBlocks(page, input, ['**gras**']);
  await page.getByRole('button', { name: /Publier le message/i }).click();

  const topicResponse = await request.get(`/api/topics/${context.topicId}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const topic = await topicResponse.json();
  const created = topic.posts.find((post: any) => post.content.includes('gras'));
  expect(created).toBeDefined();
  expect(created.editor).toBe(1);
  expect(created.content).toContain('<strong>gras</strong>');
  expect(created.content).not.toContain('**gras**');
});

test('publication inline, styles RP, BBCode, images, lecture et switch bidirectionnel', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_post');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await openTopic(page, context);

  const input = page.getByTestId('editor-markdown-input');
  await expect(input).toBeVisible();
  await expect(input).toHaveAttribute('contenteditable', 'true');
  await expect(input).toHaveAttribute('spellcheck', 'true');
  await expect(page.getByTestId('markdown-live-preview')).toHaveCount(0);

  await typeBlocks(page, input, [
    '# Rencontre',
    '!Une pensée! !!Bonjour!! §un§ §§deux§§ §§§trois§§§ ==hrp==',
    '[pnj=4]Gandalf[/pnj]',
    '[carte=12]La taverne[/carte]',
    '[hide=Indice]Texte **caché**[/hide]',
    '![Taverne](https://example.com/taverne.png){width=150 height=auto}',
    `[private=${user.username}]Secret **gras**[/private]`,
  ]);

  await expect(input.locator('h1')).toHaveText('Rencontre');
  await expect(input.locator('span.pensee')).toHaveText('Une pensée');
  await expect(input.locator('span.dialogue')).toHaveText('Bonjour');
  await expect(input.locator('span.rp1')).toHaveText('un');
  await expect(input.locator('span.rp2')).toHaveText('deux');
  await expect(input.locator('span.rp3')).toHaveText('trois');
  await expect(input.locator('span.hrp')).toHaveText('hrp');
  await expect(input.locator('[data-pnj="4"]')).toHaveText('Gandalf');
  await expect(input.locator('.hide-box')).toContainText('Texte');
  await expect(input.locator('.hide-box strong')).toHaveText('caché');
  await expect(input.locator('.private-box')).toContainText('Secret');
  await expect(input.locator('.private-box strong')).toHaveText('gras');
  await expect(input.locator('.carte-link')).toContainText('La taverne');
  await expect(input.locator('img[alt="Taverne"]')).toHaveCSS('width', '150px');

  await page.getByRole('button', { name: /Publier le message/i }).click();
  const topicResponse = await request.get(`/api/topics/${context.topicId}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const topic = await topicResponse.json();
  const created = topic.posts.find((post: any) => post.content.includes('<h1>Rencontre</h1>'));
  expect(created).toBeDefined();
  expect(created.editor).toBe(1);
  expect(created.content).toContain('<strong>gras</strong>');
  expect(created.content).toContain('<span class="dialogue">Bonjour</span>');
  expect(created.content).toContain('<span class="rp3">trois</span>');
  expect(created.content).toContain(`[private=${user.username}]`);
  expect(created.content).toContain('[hide=Indice]');
  expect(created.content).toContain('<strong>caché</strong>');
  expect(created.content).toContain('[pnj=4]Gandalf[/pnj]');
  expect(created.content).toContain('[carte=12]La taverne[/carte]');
  expect(created.content).toMatch(/<img[^>]+src="https:\/\/example.com\/taverne.png"/);
  expect(created.content).toMatch(/<img[^>]+style="[^"]*width: 150px/);
  expect(created.content).not.toContain('# Rencontre');
  expect(created.content).not.toContain('!!Bonjour!!');
  expect(created.content).not.toContain('§§§trois§§§');
  expect(created.content).not.toContain('![Taverne](');

  const post = page.locator(`[data-post-id="${created.id}"]`);
  await expect(post.locator('.post-content-container h1')).toHaveText('Rencontre');
  await expect(post.locator('.post-content-container span.rp3')).toHaveText('trois');
  await expect(post.locator('.post-content-container [data-pnj="4"]')).toContainText('Gandalf');
  await expect(post.locator('.post-content-container .hide-box')).toContainText('Texte');

  // La lecture Markdown reste disponible même lorsque la saisie est désactivée.
  setFeature('markdown-editor', false);
  await page.reload();
  await expect(page.locator(`[data-post-id="${created.id}"] .post-content-container h1`)).toHaveText('Rencontre');
  await expect(page.getByTestId('editor-mode-switch')).toHaveCount(0);
  setFeature('markdown-editor', true);
  await page.reload();

  const editedPost = page.locator(`[data-post-id="${created.id}"]`);
  await editedPost.getByTitle('Modifier ce message').click();
  const editInput = editedPost.getByTestId('editor-markdown-input');
  await expect(editInput).toHaveAttribute('contenteditable', 'true');
  await expect(editInput.locator('span.dialogue')).toHaveText('Bonjour');
  await expect(editInput.locator('span.rp3')).toHaveText('trois');
  await expect(editInput.locator('[data-pnj="4"]')).toHaveText('Gandalf');
  await expect(editInput.locator('.hide-box')).toContainText('Texte');
  await expect(editInput.locator('img[alt="Taverne"]')).toHaveCSS('width', '150px');

  await editedPost.getByTestId('editor-mode-wysiwyg').click();
  await expect(editedPost.locator('div[contenteditable="true"]')).toBeVisible();
  await expect(editedPost.locator('div[contenteditable="true"] span.rp3')).toHaveText('trois');
  await expect(editedPost.locator('div[contenteditable="true"] strong').filter({ hasText: /^gras$/ })).toHaveText('gras');

  await editedPost.getByTestId('editor-mode-markdown').click();
  await expect(editedPost.getByTestId('editor-markdown-input').locator('span.dialogue')).toHaveText('Bonjour');
  await expect(editedPost.getByTestId('editor-markdown-input').locator('span.rp3')).toHaveText('trois');

  await editedPost.getByTestId('editor-mode-wysiwyg').click();
  await expect(editedPost.getByTestId('editor-mode-wysiwyg')).toHaveAttribute('aria-pressed', 'true');
  await editedPost.getByRole('button', { name: 'Enregistrer' }).click();
  const updatedResponse = await request.get(`/api/topics/${context.topicId}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const updated = (await updatedResponse.json()).posts.find((post: any) => post.id === created.id);
  expect(updated.editor).toBe(0);
  expect(updated.content).toContain('<strong>gras</strong>');
  expect(updated.content).not.toContain('**gras**');
});

test('le brouillon conserve son contenu, son mode et son formatage inline', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_draft');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await openTopic(page, context);

  const input = page.getByTestId('editor-markdown-input');
  await typeBlocks(page, input, ['Brouillon **Markdown**']);
  await expect(input.locator('strong')).toHaveText('Markdown');
  await expect(page.getByText('Brouillon enregistré')).toBeVisible({ timeout: 10000 });
  await page.reload();

  const reloaded = page.getByTestId('editor-markdown-input');
  await expect(reloaded).toContainText('Brouillon');
  await expect(reloaded.locator('strong')).toHaveText('Markdown');
  await expect(page.getByTestId('editor-mode-markdown')).toHaveAttribute('aria-pressed', 'true');
  const response = await request.get(`/api/topics/${context.topicId}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const { draft } = await response.json();
  expect(draft.editor).toBe(1);
  expect(draft.content).toContain('Brouillon <strong>Markdown</strong>');
  expect(draft.content).not.toContain('**Markdown**');
});

test('coller une image en Markdown la téléverse et insère un nœud image inline', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_image');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await openTopic(page, context);

  await pasteTinyImage(page);

  const input = page.getByTestId('editor-markdown-input');
  const image = input.locator('img[alt="image-colle.png"]');
  await expect(image).toBeVisible({ timeout: 10000 });
  expect(await image.getAttribute('src')).toMatch(/\/files\//);
  expect(await image.getAttribute('src')).not.toContain('data:image');
  await expect(page.getByTestId('markdown-live-preview')).toHaveCount(0);
});

test('la saisie pendant un upload d’image ne doit pas être perdue', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_upload_race');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await page.route(`**/api/campaigns/${context.campaignId}/upload`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ url: '/files/editor/test/image-colle.png', filename: 'image-colle.png' }),
    });
  });
  await openTopic(page, context);

  const input = page.getByTestId('editor-markdown-input');
  await typeBlocks(page, input, ['Avant']);
  await pasteTinyImage(page);
  await page.keyboard.type(' pendant ', { delay: 50 });

  await expect(input.locator('img[alt="image-colle.png"]')).toBeVisible({ timeout: 10000 });
  await expect(input).toContainText('Avant');
  await expect(input).toContainText('pendant');
});

test('le premier message d’un nouveau sujet de campagne peut être publié en Markdown inline', async ({ page, request }) => {
  const user = await registerUser(request, 'e2e_md_topic');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);
  await page.addInitScript((token) => localStorage.setItem('jdroll_token', token), user.token);
  await page.goto(`/forum/${context.campaignId}`);

  await page.getByTitle('Activer ou désactiver le mode administration du forum').click();
  await page.getByTitle('Créer un sujet dans cette section').first().click();
  const modal = page.locator('div.fixed.inset-0').filter({ hasText: 'Créer un nouveau sujet' });
  await modal.getByPlaceholder(/Chapitre 1/).fill('Sujet créé en Markdown');
  const input = modal.getByTestId('editor-markdown-input');
  await expect(input).toBeVisible();
  await expect(input).toHaveAttribute('contenteditable', 'true');
  await typeBlocks(page, input, ['# Ouverture', 'Premier **Markdown**']);
  await expect(input.locator('h1')).toHaveText('Ouverture');
  await expect(input.locator('strong')).toHaveText('Markdown');
  await expect(modal.getByTestId('markdown-live-preview')).toHaveCount(0);
  await modal.getByRole('button', { name: 'Créer le sujet' }).click();
  await expect(page.getByText('Sujet créé avec succès !')).toBeVisible();

  const forumResponse = await request.get(`/api/campaigns/${context.campaignId}/forum`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const forum = await forumResponse.json();
  const createdTopic = forum.sections
    .flatMap((section: any) => section.topics)
    .find((topic: any) => topic.title === 'Sujet créé en Markdown');
  expect(createdTopic).toBeDefined();
  const topicResponse = await request.get(`/api/topics/${createdTopic.id}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const createdPost = (await topicResponse.json()).posts[0];
  expect(createdPost.editor).toBe(1);
  expect(createdPost.content).toContain('<h1>Ouverture</h1>');
  expect(createdPost.content).toContain('Premier <strong>Markdown</strong>');
  expect(createdPost.content).not.toContain('Premier **Markdown**');

  await page.goto(`/forum/${context.campaignId}/${createdTopic.id}`);
  await expect(page.locator('.post-content-container h1').first()).toHaveText('Ouverture');
  await expect(page.locator('.post-content-container strong').first()).toHaveText('Markdown');
});

test('le correcteur Tiptap souligne les erreurs et propose la correction au clic', async ({ page, request }) => {
  setFeature('grammar-checker', true);
  const user = await registerUser(request, 'e2e_md_grammar');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);

  await page.route('**/api/grammar/check', async (route) => {
    const body = route.request().postDataJSON();
    const offset = body.text.indexOf('monde');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        matches: [{
          offset,
          length: 5,
          message: 'Suggestion de correction',
          shortMessage: 'Correction',
          replacements: ['tout le monde'],
          ruleId: 'E2E_RULE',
          category: 'Orthographe',
        }],
      }),
    });
  });

  await openTopic(page, context);
  const input = page.getByTestId('editor-markdown-input');
  await expect(input).toHaveAttribute('spellcheck', 'true');
  await typeBlocks(page, input, ['Bonjour **monde**']);

  const error = page.getByTestId('markdown-grammar-error').first();
  await expect(error).toBeVisible({ timeout: 10000 });
  await expect(error).toHaveCSS('border-bottom-color', 'rgba(217, 119, 6, 0.9)');
  await expect(page.getByTestId('markdown-grammar-matches')).toHaveCount(0);
  await expect(page.getByTestId('markdown-grammar-replacement')).toHaveCount(0);

  await error.click();
  const replacement = page.getByTestId('markdown-grammar-replacement').first();
  await expect(replacement).toBeVisible();

  const cursor = await input.evaluate((element) => {
    const selection = window.getSelection();
    const word = Array.from(element.querySelectorAll('strong')).find((node) => node.textContent === 'monde');
    return {
      focused: document.activeElement === element,
      inWord: Boolean(word?.firstChild && (
        selection?.anchorNode === word.firstChild || selection?.focusNode === word.firstChild
      )),
      selectedText: selection?.toString(),
    };
  });
  expect(cursor.focused).toBe(true);
  expect(cursor.inWord).toBe(true);
  expect(cursor.selectedText).toBe('monde');

  await replacement.click();
  await expect(input).toContainText('Bonjour tout le monde');
  await expect(input).not.toContainText('**');
});

test('le correcteur Tiptap conserve les suggestions pendant une nouvelle vérification', async ({ page, request }) => {
  setFeature('grammar-checker', true);
  const user = await registerUser(request, 'e2e_md_grammar_chain');
  await setDefaultEditor(request, user, 'markdown');
  const context = await createTopic(request, user);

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

  await openTopic(page, context);
  const input = page.getByTestId('editor-markdown-input');
  await typeBlocks(page, input, ['Bonjour monde mauvais']);

  const errors = page.getByTestId('markdown-grammar-error');
  await expect(errors).toHaveCount(2, { timeout: 10000 });
  await errors.first().click();
  await page.getByTestId('markdown-grammar-replacement').first().click();
  await expect(input).toContainText('Bonjour tout le monde mauvais');

  try {
    // La requête sur le nouveau texte est en cours : la seconde suggestion
    // doit rester visible et utilisable sans attendre sa réponse.
    await secondRequestStarted;
    const remainingError = page.getByTestId('markdown-grammar-error').first();
    await expect(remainingError).toBeVisible();
    await remainingError.click();
    const secondReplacement = page.getByTestId('markdown-grammar-replacement').first();
    await expect(secondReplacement).toBeVisible();
    await secondReplacement.click();
    await expect(input).toContainText('Bonjour tout le monde bon');
  } finally {
    releaseSecondRequest?.();
  }
});
