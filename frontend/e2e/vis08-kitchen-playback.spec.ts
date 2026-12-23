import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { test, expect, type Page } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * VIS08 - AI-Directed Pizza Assembly-Line Animation.
 *
 * The viewer reads the active plan, the preparation queue and the kitchen
 * revision of the plan from the REST APIs. Here those answers are the example
 * of the planning contract v1 (docs/contracts), so the AI mode can be shown
 * without running the Prolog planner, and the kitchen is the seed
 * configuration A (two ovens). Set VIS08_EVIDENCE=1 to save the screenshots
 * used as visual evidence in docs/user-stories/VIS/VIS08/evidence.
 */

const ROOT = resolve(__dirname, '../..');
const CONTRACT = JSON.parse(readFileSync(resolve(ROOT, 'docs/contracts/preparation-planning-v1.example.json'), 'utf8'));
const KITCHEN = JSON.parse(readFileSync(
  resolve(ROOT, 'backend/src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json'), 'utf8'));
const EVIDENCE = resolve(ROOT, 'docs/user-stories/VIS/VIS08/evidence');

const component = (productId: string, name: string, pizzaComponentTypeCode: string) =>
  ({ productId, name, pizzaComponentTypeCode });

const DOUGH = component('dough-traditional', 'Massa tradicional', 'BASE_DOUGH');
const TOMATO = component('sauce-tomato', 'Molho de tomate', 'BASE_SAUCE');
const CREAM = component('sauce-cream', 'Molho branco de natas', 'BASE_SAUCE');
const MOZZARELLA = component('cheese-mozzarella', 'Mozzarella', 'CHEESE');

const RECIPES: Record<string, { name: string; doughUnits: number; components: ReturnType<typeof component>[] }> = {
  'ORD-000101-01': { name: 'Margherita', doughUnits: 2, components: [DOUGH, TOMATO, MOZZARELLA, component('basil', 'Manjericão fresco', 'TOPPING')] },
  'ORD-000101-02': { name: 'Pepperoni', doughUnits: 3, components: [DOUGH, TOMATO, MOZZARELLA, component('pepperoni', 'Pepperoni', 'TOPPING')] },
  'ORD-000101-03': { name: 'Funghi', doughUnits: 2, components: [DOUGH, TOMATO, MOZZARELLA, component('mushrooms', 'Cogumelos', 'TOPPING'), component('olives', 'Azeitonas pretas', 'TOPPING')] },
  'ORD-000102-01': { name: 'Havaiana', doughUnits: 1, components: [DOUGH, TOMATO, MOZZARELLA, component('ham', 'Fiambre', 'TOPPING'), component('pineapple', 'Ananás', 'TOPPING')] },
  'ORD-000102-02': { name: 'Especial', doughUnits: 2, components: [DOUGH, CREAM, MOZZARELLA, component('bacon', 'Bacon', 'TOPPING'), component('onion', 'Cebola roxa', 'TOPPING'), component('corn', 'Milho', 'TOPPING')] },
  'ORD-000103-01': { name: 'Vegetariana', doughUnits: 3, components: [DOUGH, TOMATO, MOZZARELLA, component('peppers', 'Pimentos verdes', 'TOPPING'), component('olives', 'Azeitonas pretas', 'TOPPING'), component('tomatoes', 'Tomate cereja', 'TOPPING')] },
};

function activePlan(result = CONTRACT.result) {
  return {
    id: 'plan-e2e', status: 'ACTIVE', version: 3, simulation: false,
    kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 1 },
    result,
  };
}

const queueItems = () => Object.entries(RECIPES).map(([id, recipe], index) => ({
  id,
  orderNumber: id.slice(0, 10),
  acceptanceSequence: index + 1,
  confirmedAt: CONTRACT.result.planOrigin,
  status: 'PENDING',
  pizza: { kind: 'PREDEFINED', pizzaSizeCode: 'M', sizeName: 'Média', ...recipe },
}));

async function stubKitchen(page: Page, plans: unknown[]): Promise<void> {
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const record = { code: 'laprizza-kitchen-conf-a', name: KITCHEN.name, revision: 1, isActive: true, content: KITCHEN };

  await page.route('**/api/kitchen-configurations/active', route => route.fulfill(json(record)));
  await page.route('**/api/kitchen-configurations/*/revisions/*', route => route.fulfill(json(record)));
  await page.route('**/api/preparation-plans/active', route => route.fulfill(json(plans)));
  await page.route('**/api/preparation-plans?*', route => route.fulfill(json([])));
  await page.route('**/api/preparation-queue/items?*', route => route.fulfill(json({ items: queueItems() })));
}

async function openViewer(page: Page): Promise<void> {
  await page.goto('/management/kitchen');
  // The playback controls appear once the 3D line is loaded and can be animated.
  await expect(page.locator('.playback-bar')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.viewer-status')).toHaveCount(0);
}

// Seconds since the plan origin, from the clock readout "(+mm:ss)".
async function elapsedS(page: Page): Promise<number> {
  const match = /(\d+):(\d+)/.exec(await page.locator('.readout dd small').textContent() ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

// The browser clock is fake (page.clock): rendering the 3D kitchen without a
// GPU is so slow that real waits land on arbitrary instants. Time is frozen,
// moved forward by exactly what the plan needs, and the playback is paused there.
async function freezeTime(page: Page): Promise<void> {
  // The margin covers the time the busy page takes to answer.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000));
}

// Pauses the playback at the given simulated instant (time must be frozen).
// Each step of 200 ms lets the page render a frame and refresh the readout.
async function pauseAt(page: Page, seconds: number, speed: number): Promise<void> {
  const step = 200;
  await page.clock.runFor(step);
  const now = await elapsedS(page);
  await page.clock.fastForward(Math.max(0, ((seconds - now) * 1_000) / speed - step));
  await page.clock.runFor(step);
  await page.getByTestId('transport').getByRole('button', { name: 'Pause' }).click();
  await page.clock.resume();
}

async function play(page: Page): Promise<void> {
  await page.getByTestId('transport').getByRole('button', { name: 'Play' }).click();
}

async function evidence(page: Page, name: string): Promise<void> {
  if (process.env['VIS08_EVIDENCE']) {
    mkdirSync(EVIDENCE, { recursive: true });
    // The page keeps animating: capture its area instead of waiting for it to be still.
    const box = await page.locator('.kitchen-page').boundingBox();
    await page.screenshot({ path: resolve(EVIDENCE, `${name}.png`), clip: box ?? undefined, fullPage: true });
  }
}

test.describe('VIS08 - Kitchen viewer playback', () => {
  test.use({ storageState: storageStateFor('manager'), viewport: { width: 1400, height: 1300 } });
  // Loading and capturing the 3D kitchen (models and textures) takes most of the time.
  test.describe.configure({ timeout: 240_000 });

  test('plays the active AI plan with two ovens, parallel assembly and a visible acceleration factor', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await stubKitchen(page, [activePlan()]);
    await page.clock.install();
    await openViewer(page);

    await expect(page.getByTestId('plan-badge')).toContainText('v3');
    await expect(page.getByTestId('standalone-badge')).toHaveCount(0);
    await expect(page.locator('app-plan-timeline')).toBeVisible();
    await expect(page.getByTestId('speed')).toHaveText('×1');

    await page.getByRole('button', { name: '×10' }).click();
    await expect(page.getByTestId('speed')).toHaveText('×10');
    await freezeTime(page);
    await play(page);

    // 30 s into the plan: both employees are assembling.
    await pauseAt(page, 30, 10);
    expect(await elapsedS(page)).toBeGreaterThanOrEqual(30);
    expect(await elapsedS(page)).toBeLessThanOrEqual(31);
    await evidence(page, '01-ai-plan-parallel-assembly');

    // Raising the speed keeps the simulated instant.
    await page.getByRole('button', { name: '×30' }).click();
    await expect(page.getByTestId('speed')).toHaveText('×30');
    const instant = await elapsedS(page);
    expect(instant).toBeGreaterThanOrEqual(30);
    expect(instant).toBeLessThanOrEqual(31);

    // 88 s: three pizzas baking in both ovens while assembly goes on.
    await freezeTime(page);
    await play(page);
    await pauseAt(page, 88, 30);
    await evidence(page, '02-ai-plan-two-ovens');

    // The plan ends at 238 s; the clock stops by itself.
    await play(page);
    await page.clock.fastForward((160 * 1_000) / 30);
    await expect(page.locator('.viewer-panel--done')).toBeVisible({ timeout: 20_000 });
    await evidence(page, '03-ai-plan-finished');
    expect(errors).toEqual([]);
  });

  test('blocks an invalid plan with its reasons instead of animating a guess', async ({ page }) => {
    const result = structuredClone(CONTRACT.result);
    result.activities[1].durationS = 1;
    await stubKitchen(page, [activePlan(result)]);
    await openViewer(page);

    const blocked = page.getByTestId('plan-blocked');
    await expect(blocked).toBeVisible({ timeout: 30_000 });
    await expect(blocked).toContainText('ORD-000102-02:COOKING');
    await expect(page.getByTestId('transport')).toHaveCount(0);
    await evidence(page, '04-ai-plan-blocked');
  });

  test('without an active plan it is unavailable; the local simulation only runs when chosen and is labelled', async ({ page }) => {
    await stubKitchen(page, []);
    await page.clock.install();
    await openViewer(page);

    await expect(page.getByTestId('plan-unavailable')).toBeVisible();
    await expect(page.getByTestId('standalone-badge')).toHaveCount(0);

    await page.locator('.mode-switch button').nth(1).click();
    await expect(page.getByTestId('standalone-badge')).toBeVisible();
    await expect(page.locator('.local-stripe')).toBeVisible();

    // One assembly bar per local pizza: unlike the pending and in-progress
    // counts, it does not drop when a pizza finishes during the check.
    const pizzas = page.locator('app-plan-timeline .bar--assembly');
    const before = await pizzas.count();
    await page.locator('canvas.viewer-canvas').click();
    await page.keyboard.press('p');
    await expect(pizzas).toHaveCount(before + 1);

    // From the start at ×10, 120 s in (LOCAL-001 assembles for 55 s and
    // LOCAL-002 for 63 s, by the AI07 rule): LOCAL-002 bakes while LOCAL-003
    // is assembled.
    await page.getByRole('button', { name: '×10' }).click();
    await freezeTime(page);
    await page.getByTestId('transport').getByRole('button', { name: 'Restart' }).click();
    await pauseAt(page, 120, 10);
    await evidence(page, '05-standalone-simulation');
  });
});
