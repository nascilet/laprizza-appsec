import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * WEB08 - Client order creation, quotation and submission.
 * Guests and customers build a multi-pizza order, see the back-end quote and
 * submit it with a delivery marker; the submission confirms the order.
 */

// Assertions that wait for an API answer. Against the development server the
// browser queues API calls behind hundreds of module requests (six connections
// per host), so a call that takes milliseconds on the back end can take a few
// seconds here.
const API = { timeout: 15_000 };

// A marker per test run, released afterwards so runs never exhaust M01-M99.
const usedMarkers = new Set<string>();

function freshMarker(): string {
  let code: string;
  do {
    code = `M${String(10 + Math.floor(Math.random() * 90)).padStart(2, '0')}`;
  } while (usedMarkers.has(code));
  usedMarkers.add(code);
  return code;
}

async function releaseMarkers(request: APIRequestContext): Promise<void> {
  const csrf = (await (await request.get('/api/auth/csrf')).json()).csrfToken as string;

  for (const code of usedMarkers) {
    await request.post(`/api/delivery-markers/${code}/release`, {
      headers: { 'X-CSRF-Token': csrf },
      data: { reason: 'E2E clean-up' }
    });
  }
}

// The first pizza card of the order page that can be ordered, and its name.
async function firstPizzaCard(page: Page): Promise<{ card: ReturnType<Page['locator']>; name: string }> {
  const card = page.locator('.product-card', { has: page.getByTestId('card-order') }).first();
  await expect(card).toBeVisible(API);
  return { card, name: (await card.locator('h3').textContent())!.trim() };
}

async function addFirstPredefinedPizza(page: Page, quantity: number): Promise<void> {
  // "Order" on the card opens its details, in the size of its "from" price.
  const { card, name } = await firstPizzaCard(page);

  await card.getByTestId('card-order').click();
  const detail = page.getByTestId('product-detail');
  await expect(detail.locator('h2')).toHaveText(name);

  for (let count = 1; count < quantity; count += 1) {
    await detail.getByRole('button', { name: /one more/i }).click();
  }

  await detail.getByTestId('detail-order').click();
  await expect(page.getByTestId('product-added')).toBeVisible();
  await detail.getByRole('button', { name: /keep browsing/i }).click();
}

async function addPersonalizedPizza(page: Page): Promise<void> {
  // The banner opens the studio, empty, over the page, with every step on
  // show. Each step needs a decision: a size, then a component, or "none" on
  // the optional steps. The last step gets a topping.
  await page.getByTestId('open-studio').click();
  const groups = page.locator('.studio .group');
  await expect(groups.first()).toBeVisible(API);
  const count = await groups.count();

  for (let index = 0; index < count; index += 1) {
    const group = groups.nth(index);
    const none = group.getByTestId('choose-none');

    if (index === 0) {
      await group.locator('[data-size]').first().click();
    } else if (index < count - 1 && (await none.count())) {
      await none.click();
    } else {
      await group.locator('.option.component').first().click();
    }
  }

  await expect(page.locator('.studio app-pizza-canvas g[data-topping]')).toHaveCount(1);
  await page.getByTestId('add-custom').click();
  // Added, the studio closes and the page confirms it.
  await expect(page.getByTestId('studio-added')).toBeVisible();
}

test.describe('WEB08 - client ordering', () => {
  test.afterAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStateFor('manager') });
    await releaseMarkers(context.request);
    await context.close();
  });

  test('a guest orders predefined and personalized pizzas for a table', async ({ page }) => {
    const marker = freshMarker();

    await page.goto('/order');
    await addFirstPredefinedPizza(page, 2);
    await addPersonalizedPizza(page);
    await expect(page.getByTestId('cart-count')).toHaveText('3');
    await expect(page.getByTestId('cart-total')).toContainText('€');

    await page.getByRole('link', { name: /shopping cart/i }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByTestId('quote-total')).toContainText('€', API);

    // A malformed marker is refused before anything is sent.
    await page.locator('#delivery-marker').fill('m07');
    await page.getByTestId('submit-order').click();
    await expect(page.locator('#marker-error')).toBeVisible();
    await expect(page).toHaveURL(/\/cart$/);

    await page.locator('#delivery-marker').fill(marker);
    await page.getByTestId('submit-order').click();

    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/, API);
    await expect(page.getByTestId('order-number')).toHaveText(/ORD-\d{6}/, API);
    await expect(page.getByTestId('order-marker')).toContainText(marker);
    await expect(page.getByTestId('order-status')).toContainText(/confirmed/i);
    // Each pizza shows how far the kitchen is, and the open order stays in
    // the header ("My order") until the client has received it.
    await expect(page.getByTestId('pizza-state').first()).toContainText(/waiting/i);
    await expect(page.getByTestId('nav-active-order')).toBeVisible();

    // The guest reads the order again in the same browser session.
    await page.reload();
    await expect(page.getByTestId('order-number')).toHaveText(/ORD-\d{6}/, API);
  });

  test('a marker already in use is explained and the draft is kept', async ({ page, request }) => {
    const marker = freshMarker();
    const catalogue = await (await request.get('/api/catalogue/products')).json();
    const pizza = catalogue.products.find((entry: { isPredefinedPizza: boolean; availableSizes?: unknown[] }) =>
      entry.isPredefinedPizza && (entry.availableSizes ?? []).length > 0);

    // Another order takes the marker first.
    const taken = await request.post('/api/orders', {
      headers: { 'Idempotency-Key': `e2e-${Date.now()}-taken` },
      data: {
        items: [{ kind: 'PREDEFINED', productId: pizza.id, pizzaSizeCode: pizza.availableSizes[0].code, quantity: 1 }],
        fulfilment: { type: 'TABLE', markerCode: marker }
      }
    });
    expect(taken.status()).toBe(201);

    await page.goto('/order');
    await addFirstPredefinedPizza(page, 1);
    await page.goto('/cart');
    await page.locator('#delivery-marker').fill(marker);
    await page.getByTestId('submit-order').click();

    await expect(page.locator('#marker-error')).toContainText(/already in use/i, API);
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.locator('.line')).toHaveCount(1);

    // Correcting only the marker is enough.
    await page.locator('#delivery-marker').fill(freshMarker());
    await page.getByTestId('submit-order').click();
    await expect(page).toHaveURL(/\/orders\//, API);
  });

  test('a menu pizza is opened complete in the studio, changed and quoted as personalized', async ({ page }) => {
    await page.goto('/order');
    const { card, name } = await firstPizzaCard(page);

    await card.getByTestId('card-customize').click();
    await expect(page.getByTestId('custom-name')).toHaveText(name, API);
    // Its default toppings are already on the pizza.
    const before = await page.locator('.studio app-pizza-canvas g[data-topping]').count();

    await page.locator('.studio .group').last().locator('.option.component:not(.selected)').first().click();
    await expect(page.locator('.studio app-pizza-canvas g[data-topping]')).toHaveCount(before + 1);
    await expect(page.getByTestId('custom-name')).toContainText(`${name} (customized)`);

    await page.getByTestId('add-custom').click();
    await page.goto('/cart');
    await expect(page.locator('.line h3')).toContainText(`${name} (customized)`);
    await expect(page.getByTestId('quote-total')).toContainText('€', API);
  });

  test('drinks, starters and desserts are on the home menu only, ordered at the restaurant', async ({ page }) => {
    await page.goto('/order');
    await expect(page.locator('.product-card').first()).toBeVisible(API);
    await expect(page.getByRole('tab', { name: /drinks/i })).toHaveCount(0);

    await page.goto('/');
    await page.locator('#menu').getByRole('tab', { name: /drinks/i }).click(API);
    await page.locator('#menu .product-card .card-link').first().click();
    await expect(page.getByTestId('pizzas-only')).toBeVisible();
    await expect(page.getByTestId('detail-order')).toHaveCount(0);
  });

  test.describe('as a customer', () => {
    test.use({ storageState: storageStateFor('customer') });

    test('the order is bound to the account and listed in my orders', async ({ page }) => {
      await page.goto('/order');
      await addFirstPredefinedPizza(page, 1);
      await page.goto('/cart');
      await page.getByLabel(/not at a table/i).check();
      await page.getByTestId('submit-order').click();

      await expect(page).toHaveURL(/\/orders\//, API);
      const number = (await page.getByTestId('order-number').textContent())?.trim();

      await page.goto('/account/orders');
      await expect(page.locator('.order-row .number', { hasText: number! })).toBeVisible(API);
    });
  });
});
