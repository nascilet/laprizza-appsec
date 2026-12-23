import { test, expect } from '@playwright/test';

import { account, storageStateFor } from './support/env';

/**
 * WEB01 - SPA Setup and Integration.
 * One SPA for every role, data read from the real back end, and the 3D viewer
 * and AI pages kept inside the common navigation and session.
 */

test.describe('WEB01 - SPA setup and integration', () => {
  test('the SPA is served and reaches the back end through the same origin', async ({ page, request }) => {
    const health = await request.get('/api/health');
    expect(health.ok()).toBe(true);

    await page.goto('/');
    await expect(page.locator('header.customer-header')).toBeVisible();
    await expect(page.locator('main#main-content')).toBeVisible();
  });

  test.describe('as a Manager', () => {
    test.use({ storageState: storageStateFor('manager') });

    test('business data is read from the back end, not from mocks', async ({ page }) => {
      const response = page.waitForResponse(
        r => r.url().endsWith('/api/product-categories') && r.request().method() === 'GET'
      );

      await page.goto('/management/categories');

      expect((await response).status()).toBe(200);
      await expect(page.locator('table, .empty-state').first()).toBeVisible();
    });

    test('the 3D viewer and AI pages keep the common navigation and session', async ({ page }) => {
      const { name } = account('manager');

      for (const path of ['/management/kitchen', '/management/forecasts', '/management/planning']) {
        await page.goto(path);

        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.locator('aside.sidebar nav.sidebar-nav')).toBeVisible();
        await expect(page.locator('.management-brand-logo')).toBeVisible();
        await expect(page.locator('.sidebar-profile')).toContainText(name);
      }
    });

    test('a back-end failure is shown in plain language without internal details', async ({ page }) => {
      await page.route('**/api/product-categories', route =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'MongoServerError: connection refused',
            stack: 'Error: boom\n    at CategoryRepository.findAll (/app/src/x.js:1:1)'
          })
        })
      );

      await page.goto('/management/categories');

      const alert = page.locator('main [role="alert"]').first();
      await expect(alert).toBeVisible();
      await expect(page.locator('main')).not.toContainText('MongoServerError');
      await expect(page.locator('main')).not.toContainText('CategoryRepository');
    });
  });

  test.describe('one interface for different roles', () => {
    test('a Customer gets the customer area', async ({ browser }) => {
      const context = await browser.newContext({ storageState: storageStateFor('customer') });
      const page = await context.newPage();

      await page.goto('/account');
      await expect(page).toHaveURL(/\/account/);
      await expect(page.locator('header.customer-header')).toBeVisible();

      await context.close();
    });

    test('Staff gets the management portal in the same application', async ({ browser }) => {
      const context = await browser.newContext({ storageState: storageStateFor('staff') });
      const page = await context.newPage();

      await page.goto('/management');
      await expect(page).toHaveURL(/\/management$/);
      await expect(page.locator('aside.sidebar')).toBeVisible();

      await context.close();
    });
  });
});
