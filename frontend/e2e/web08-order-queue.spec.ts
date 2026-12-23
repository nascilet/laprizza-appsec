import { test, expect, type APIRequestContext } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * WEB08 (internal) - The kitchen's order queue for Staff and Managers.
 * An order submitted by a client appears in the live queue with its marker
 * and each pizza's identifier; a pizza opens its plan and history; releasing
 * a marker is the Manager's action, shown disabled to Staff (AA08).
 */

// Assertions that wait for an API answer (see web08-client-ordering.spec.ts).
const API = { timeout: 15_000 };

const marker = `M${String(10 + Math.floor(Math.random() * 90)).padStart(2, '0')}`;
let orderNumber = '';

async function submitGuestOrder(request: APIRequestContext): Promise<string> {
  const catalogue = await (await request.get('/api/catalogue/products')).json();
  const pizza = catalogue.products.find((entry: { isPredefinedPizza: boolean; availableSizes?: unknown[] }) =>
    entry.isPredefinedPizza && (entry.availableSizes ?? []).length > 0);

  // The browser context holds a cookie, so the CSRF token goes with it.
  const csrf = (await (await request.get('/api/auth/csrf')).json()).csrfToken as string;

  const response = await request.post('/api/orders', {
    headers: { 'Idempotency-Key': `e2e-queue-${Date.now()}`, 'X-CSRF-Token': csrf },
    data: {
      items: [{ kind: 'PREDEFINED', productId: pizza.id, pizzaSizeCode: pizza.availableSizes[0].code, quantity: 2 }],
      fulfilment: { type: 'TABLE', markerCode: marker }
    }
  });
  expect(response.status(), await response.text()).toBe(201);

  return (await response.json()).orderNumber as string;
}

test.describe('WEB08 - internal order queue', () => {
  // A guest submits the order the kitchen will see.
  test.beforeAll(async ({ browser }) => {
    const guest = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: { cookies: [], origins: [] } });
    orderNumber = await submitGuestOrder(guest.request);
    await guest.close();
  });

  // The marker is freed even if a test fails before the Manager releases it
  // (a second release of a free marker answers 404, which is fine).
  test.afterAll(async ({ browser }) => {
    const manager = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: storageStateFor('manager') });
    const csrf = (await (await manager.request.get('/api/auth/csrf')).json()).csrfToken as string;
    await manager.request.post(`/api/delivery-markers/${marker}/release`, {
      headers: { 'X-CSRF-Token': csrf },
      data: { reason: 'E2E clean-up' }
    });
    await manager.close();
  });

  test.describe('as Staff', () => {
    test.use({ storageState: storageStateFor('staff') });

    test('sees the order live with its marker and pizzas, but cannot release the marker', async ({ page }) => {
      await page.goto('/management/orders');

      await expect(page.getByTestId('live-badge')).toBeVisible();
      const order = page.getByTestId('open-order').filter({ hasText: orderNumber });
      await expect(order).toBeVisible(API);
      await expect(order).toContainText(marker);
      await expect(order.locator('.pizza-id')).toHaveText([`${orderNumber}-01`, `${orderNumber}-02`]);
      await expect(order.getByTestId('release-marker')).toBeDisabled();

      // A pizza opens its plan and history, without customer data.
      await order.getByTestId('pizza-details').first().click();
      const detail = order.getByTestId('pizza-detail');
      await expect(detail).toBeVisible();
      await expect(detail).toContainText(/history/i);
    });
  });

  test.describe('as Manager', () => {
    test.use({ storageState: storageStateFor('manager') });

    test('releases the marker of an order that will not complete, with a reason', async ({ page }) => {
      await page.goto('/management/orders');

      const order = page.getByTestId('open-order').filter({ hasText: orderNumber });
      await expect(order).toBeVisible(API);

      await order.getByTestId('release-marker').click();
      await order.locator('input[type="text"]').fill('E2E clean-up');
      await order.getByRole('button', { name: /^release$/i }).click();

      await expect(page.locator('.feedback-outlet [role="status"]').last()).toContainText(marker, API);
    });
  });
});
