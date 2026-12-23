import { test, expect, Page } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * WEB02 - Consistent Layout and Navigation.
 * Restaurant identity and navigation always visible, EN/PT kept across
 * navigation, responsive layout, keyboard use and the current section.
 */

async function scrollToBottom(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
}

test.describe('WEB02 - Consistent layout and navigation', () => {
  test.describe('public area', () => {
    test('shows the restaurant name, logo, navigation and content, also after scrolling', async ({ page }) => {
      await page.goto('/privacy');

      const header = page.locator('header.customer-header');
      await expect(header.getByRole('img', { name: 'LaPrizza' })).toBeVisible();
      await expect(header.getByRole('navigation')).toBeVisible();
      await expect(page.locator('main#main-content')).toBeVisible();

      await scrollToBottom(page);
      await expect(header).toBeInViewport();
    });

    test('the selected language is kept while navigating and after reload', async ({ page }) => {
      await page.goto('/');

      const nav = page.locator('header.customer-header .nav-links');
      await expect(nav).toContainText('Home');

      await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'PT' }).click();
      await expect(nav).toContainText('Início');
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');

      await page.locator('footer.customer-footer a.footer-link').click();
      await expect(page).toHaveURL(/\/privacy$/);
      await expect(nav).toContainText('Início');

      await page.reload();
      await expect(nav).toContainText('Início');
      await expect(page.getByRole('button', { name: 'PT' })).toHaveAttribute('aria-pressed', 'true');
    });

    test('the login form can be used with the keyboard and has labelled fields', async ({ page }) => {
      await page.goto('/login');

      const email = page.locator('#login-email');
      const password = page.locator('#login-password');

      await expect(email).toHaveAccessibleName(/.+/);
      await expect(password).toHaveAccessibleName(/.+/);

      await email.focus();
      await page.keyboard.type('nobody@example.com');
      await page.keyboard.press('Tab');
      await expect(password).toBeFocused();

      await page.keyboard.type('wrong-password-123');
      await page.keyboard.press('Enter');

      // Submitted from the keyboard: the generic failure message appears.
      await expect(page.locator('form.login-form [role="alert"]')).toBeVisible();
    });

    test('the logo returns to the starting page', async ({ page }) => {
      await page.goto('/privacy');
      await page.locator('header.customer-header a.brand').click();
      await expect(page).toHaveURL(/127\.0\.0\.1:4200\/(#.*)?$/);
    });
  });

  test.describe('management portal', () => {
    test.use({ storageState: storageStateFor('manager') });

    test('shows the logo, the navigation and the current section', async ({ page }) => {
      await page.goto('/management/categories');

      await expect(page.locator('.management-brand-logo')).toBeVisible();
      await expect(page.locator('main#main-content h1')).toHaveText('Categories');

      const active = page.locator('nav.sidebar-nav a.nav-item.active');
      await expect(active).toHaveCount(1);
      await expect(active).toHaveAttribute('href', '/management/categories');

      await page.locator('a.management-brand').click();
      await expect(page).toHaveURL(/\/management$/);
    });

    test('the language is kept across management pages', async ({ page }) => {
      await page.goto('/management');
      await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'PT' }).click();

      await page.locator('nav.sidebar-nav a.nav-item[href="/management/kitchen"]').click();
      await expect(page).toHaveURL(/\/management\/kitchen$/);
      await expect(page.locator('nav.sidebar-nav')).toContainText('Visualizador da cozinha');
      await expect(page.locator('nav.sidebar-nav')).toContainText('Previsões de consumo');
    });

    test('on a small screen the navigation is still reachable from the menu button', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/management');

      const toggle = page.locator('button.menu-toggle');
      await expect(toggle).toBeVisible();
      await expect(page.locator('.breadcrumb')).toBeVisible();

      await toggle.click();
      await expect(page.locator('aside.sidebar')).toHaveClass(/sidebar-open/);
      await expect(page.locator('nav.sidebar-nav a.nav-item').first()).toBeInViewport();
    });
  });
});
