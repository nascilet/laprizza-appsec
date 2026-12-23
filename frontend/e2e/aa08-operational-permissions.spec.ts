import { test, expect, type Page } from '@playwright/test';

import { storageStateFor, type Role } from './support/env';

/**
 * AA08 - Operational permission matrix.
 * Each kind of user reaches only the pages and actions the matrix grants, and
 * the back end refuses the same operations when they are called directly.
 */

const orderLink = (page: Page) => page.locator('header a[href="/order"]');

async function expectDenied(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveURL(/\/access-denied$/);
}

async function expectAllowed(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

test.describe('AA08 - operational permission matrix', () => {
  test.describe('as a guest', () => {
    test('can open the ordering pages and the privacy policy, not the internal ones', async ({ page, request }) => {
      await page.goto('/');
      await expect(orderLink(page)).toBeVisible();

      await expectAllowed(page, '/order');
      await expectAllowed(page, '/privacy');

      await page.goto('/management/kitchen');
      await expect(page).toHaveURL(/\/login/);

      expect((await request.get('/api/preparation-queue/items')).status()).toBe(401);
      expect((await request.get('/api/catalogue/products')).status()).toBe(200);
    });
  });

  const cases: { role: Role; allowed: string[]; denied: string[]; orders: boolean; queue: number }[] = [
    { role: 'customer', allowed: ['/order', '/cart'], denied: ['/management/kitchen'], orders: true, queue: 403 },
    { role: 'staff', allowed: ['/management/kitchen'], denied: ['/order', '/management/kitchen-config', '/management/products'], orders: false, queue: 200 },
    { role: 'manager', allowed: ['/management/kitchen', '/management/kitchen-config', '/management/products'], denied: ['/order', '/management/users'], orders: false, queue: 200 },
    { role: 'administrator', allowed: ['/management/users'], denied: ['/order', '/management/kitchen', '/management/kitchen-config', '/management/products'], orders: false, queue: 403 }
  ];

  for (const { role, allowed, denied, orders, queue } of cases) {
    test.describe(`as ${role}`, () => {
      test.use({ storageState: storageStateFor(role) });

      test('reaches only the pages of its permissions', async ({ page }) => {
        for (const path of allowed) {
          await expectAllowed(page, path);
        }

        for (const path of denied) {
          await expectDenied(page, path);
        }
      });

      test(`${orders ? 'is' : 'is not'} offered ordering`, async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('header nav')).toBeVisible();

        if (orders) {
          await expect(orderLink(page)).toBeVisible();
        } else {
          await expect(orderLink(page)).toHaveCount(0);
        }
      });

      test('gets the same answer from the API when calling it directly', async ({ page }) => {
        const response = await page.request.get('/api/preparation-queue/items');

        expect(response.status()).toBe(queue);
      });
    });
  }
});
