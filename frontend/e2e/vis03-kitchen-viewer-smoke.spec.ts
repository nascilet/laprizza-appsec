import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { test, expect } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * VIS03 - Automated Pizza Assembly Line Representation (smoke test).
 *
 * The 3D content itself (counter, conveyor, robotic arms, oven) is covered by
 * the unit tests of the layout and scene. Here the viewer is checked end to
 * end: it loads the active configuration from the back end and renders a
 * scene, and it does not fall back to another layout when there is none.
 *
 * The E2E database starts empty, so when it has no active configuration the
 * seed configuration A is imported and activated through the API first.
 */

const KITCHEN = JSON.parse(readFileSync(resolve(__dirname,
  '../../backend/src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json'), 'utf8'));

test.describe('VIS03 - Kitchen viewer (smoke)', () => {
  test.use({ storageState: storageStateFor('manager') });

  test.beforeAll(async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL, storageState: storageStateFor('manager') });

    if ((await request.get('/api/kitchen-configurations/active')).status() === 404) {
      const csrf = (await (await request.get('/api/auth/csrf')).json()).csrfToken as string;
      const headers = { 'X-CSRF-Token': csrf };

      const imported = await request.post('/api/kitchen-configurations/import', { headers, data: { content: KITCHEN } });
      expect(imported.status()).toBe(201);
      const { code } = await imported.json();

      const activated = await request.patch(`/api/kitchen-configurations/${code}/activate`, { headers });
      expect(activated.ok()).toBe(true);
    }

    await request.dispose();
  });

  test('loads the active configuration from the back end and renders the scene', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const active = page.waitForResponse(r => r.url().endsWith('/api/kitchen-configurations/active'));
    await page.goto('/management/kitchen');
    expect((await active).status()).toBe(200);

    const canvas = page.locator('canvas.viewer-canvas');
    await expect(canvas).toBeVisible();

    // The playback controls appear once the line is loaded. Since VIS08 the
    // viewer opens on the AI plan, which the E2E database does not have; the
    // local simulation shows the same line without one.
    await expect(page.locator('.playback-bar')).toBeVisible({ timeout: 90_000 });
    await page.locator('.mode-switch').getByRole('button', { name: 'Local simulation' }).click();

    // Loading finishes without any error state.
    await expect(page.locator('.viewer-status')).toHaveCount(0);

    const box = await canvas.boundingBox();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.height).toBeGreaterThan(200);

    // A rendered, textured scene compresses far worse than a blank canvas.
    await page.waitForTimeout(1000);
    const image = await canvas.screenshot();
    expect(image.length).toBeGreaterThan(30_000);

    expect(errors).toEqual([]);
  });

  test('without an active configuration it explains it instead of using another layout', async ({ page }) => {
    await page.route('**/api/kitchen-configurations/active', route =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"No active configuration."}' })
    );

    await page.goto('/management/kitchen');

    await expect(page.locator('.viewer-status[role="status"]')).toBeVisible();
    // The Manager is offered the configuration page.
    await expect(page.locator('.viewer-status a[href*="kitchen-config"], .viewer-status button').first()).toBeVisible();
  });

  test('Staff can consult the viewer; a Customer cannot', async ({ browser }) => {
    const staff = await browser.newContext({ storageState: storageStateFor('staff') });
    const staffPage = await staff.newPage();
    await staffPage.goto('/management/kitchen');
    await expect(staffPage).toHaveURL(/\/management\/kitchen$/);
    await expect(staffPage.locator('canvas.viewer-canvas')).toBeVisible();
    await staff.close();

    const customer = await browser.newContext({ storageState: storageStateFor('customer') });
    const customerPage = await customer.newPage();
    await customerPage.goto('/management/kitchen');
    await expect(customerPage).toHaveURL(/\/access-denied/);
    await customer.close();
  });
});
