import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { test, expect, type Page } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * VIS13 - Assembly-line sounds of the kitchen viewer.
 *
 * The page's Web Audio is observed from inside the browser: the audio
 * contexts created and the looping sounds playing. The kitchen is the seed
 * configuration A, with no active plan (the sounds exist all the same).
 */

const ROOT = resolve(__dirname, '../..');
const KITCHEN = JSON.parse(readFileSync(
  resolve(ROOT, 'backend/src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-a.json'), 'utf8'));

interface AudioProbe {
  contexts: AudioContext[];
  loops: number;
}

async function stubKitchen(page: Page): Promise<void> {
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const record = { code: 'laprizza-kitchen-conf-a', name: KITCHEN.name, revision: 1, isActive: true, content: KITCHEN };
  await page.route('**/api/kitchen-configurations/active', route => route.fulfill(json(record)));
  await page.route('**/api/preparation-plans/active', route => route.fulfill(json([])));
  await page.route('**/api/preparation-queue/items?*', route => route.fulfill(json({ items: [] })));
}

// Counts the audio contexts and the looping sounds started and not stopped.
async function probeAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe = { contexts: [] as AudioContext[], loops: 0 };
    Object.assign(window, { audioProbe: probe });
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options?: AudioContextOptions) {
        super(options);
        probe.contexts.push(this);
      }
    };
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      probe.loops += this.loop ? 1 : 0;
      return start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      probe.loops -= this.loop ? 1 : 0;
      return stop.apply(this, args);
    };
  });
}

const audio = (page: Page) => page.evaluate(() => {
  const probe = (window as unknown as { audioProbe: AudioProbe }).audioProbe;
  return { contexts: probe.contexts.length, state: probe.contexts[0]?.state ?? null, loops: probe.loops };
});

async function openViewer(page: Page): Promise<void> {
  await page.goto('/management/kitchen');
  await expect(page.locator('.playback-bar')).toBeVisible({ timeout: 90_000 });
}

test.describe('VIS13 - Assembly-line sounds', () => {
  test.use({ storageState: storageStateFor('manager') });
  test.describe.configure({ timeout: 240_000 });

  test('plays the sounds once the page had a gesture, and never twice when the viewer is reopened', async ({ page }) => {
    await stubKitchen(page);
    await probeAudio(page);
    await openViewer(page);

    // Playwright's own page calls count as a gesture, so the wait for the
    // first click is covered by the unit tests of audio-unlock.
    await page.locator('canvas.viewer-canvas').click();
    await expect.poll(async () => (await audio(page)).loops).toBeGreaterThan(0);
    const first = await audio(page);
    expect(first.state).toBe('running');

    // Leaving stops every sound; coming back starts the same ones again, once.
    await page.locator('a[href="/management"]').first().click();
    await expect.poll(async () => (await audio(page)).loops).toBe(0);
    await page.goBack();
    await expect(page.locator('.playback-bar')).toBeVisible({ timeout: 90_000 });
    await expect.poll(async () => (await audio(page)).loops).toBe(first.loops);
    expect((await audio(page)).contexts).toBe(1);
  });

  test('shows and animates the kitchen when the browser has no audio', async ({ page }) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => message.type() === 'warning' && warnings.push(message.text()));
    await stubKitchen(page);
    await page.addInitScript(() => {
      Object.assign(window, { AudioContext: undefined, webkitAudioContext: undefined });
    });
    await openViewer(page);

    await page.locator('canvas.viewer-canvas').click();
    await page.locator('.mode-switch button').nth(1).click();
    await expect(page.getByTestId('standalone-badge')).toBeVisible();
    await expect(page.locator('app-plan-timeline .bar--assembly').first()).toBeVisible();

    expect(warnings.some(text => text.includes('Kitchen sounds unavailable'))).toBe(true);
    expect(errors).toEqual([]);
  });
});
