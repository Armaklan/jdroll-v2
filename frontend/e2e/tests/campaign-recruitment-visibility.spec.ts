import { test, expect, type Page } from '@playwright/test';

const activeCampaign = {
  id: 9001,
  name: 'Table active visible',
  mjId: 1,
  mjUsername: 'MJ Test',
  mjAvatar: '',
  mjProfil: 0,
  nbJoueurs: 4,
  nbJoueursActuel: 1,
  banniere: '',
  banniereForum: null,
  systeme: 'D&D 5e',
  univers: 'Fantasy',
  description: 'Table active pour le test.',
  statut: 0,
  isArchived: false,
  isRecrutementOpen: true,
};

const pausedCampaign = {
  ...activeCampaign,
  id: 9002,
  name: 'Table en pause masquée',
  statut: 1,
};

async function mockCampaigns(page: Page): Promise<void> {
  await page.route('**/api/campaigns?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ campaigns: [activeCampaign, pausedCampaign] }),
    });
  });
}

test.describe('Visibilité des campagnes en pause', () => {
  test('le carrousel des recrutements masque les tables en pause', async ({ page }) => {
    await mockCampaigns(page);
    await page.goto('/');

    const carousel = page.getByTestId('home-campaign-carousel');
    await expect(carousel).toBeVisible();
    await expect(carousel.getByText(activeCampaign.name, { exact: true })).toBeVisible();
    await expect(carousel.getByText(pausedCampaign.name, { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('home-campaign-carousel-slide')).toHaveCount(1);
  });

  test('la page Rejoindre une Campagne masque les tables en pause', async ({ page }) => {
    await mockCampaigns(page);
    await page.goto('/join-campaign');

    await expect(page.getByRole('heading', { name: 'Rejoindre une Campagne', level: 1 })).toBeVisible();
    await expect(page.locator(`a[href="/forum/${activeCampaign.id}"]`)).toBeVisible();
    await expect(page.locator(`a[href="/forum/${pausedCampaign.id}"]`)).toHaveCount(0);
  });

  test('le filtre Voir tout conserve les tables en pause', async ({ page }) => {
    await mockCampaigns(page);
    await page.goto('/join-campaign?filter=all');

    await expect(page.getByRole('heading', { name: 'Toutes les Campagnes', level: 1 })).toBeVisible();
    await expect(page.locator(`a[href="/forum/${activeCampaign.id}"]`)).toBeVisible();
    await expect(page.locator(`a[href="/forum/${pausedCampaign.id}"]`)).toBeVisible();
  });
});
