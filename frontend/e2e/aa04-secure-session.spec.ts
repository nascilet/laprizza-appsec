import { test, expect } from '@playwright/test';

import { loginAs, SESSION_COOKIE } from './support/login';

/**
 * AA04 - Secure Session Handling.
 * Each test logs in on its own: logout revokes the session on the server, so
 * the sessions saved by auth.setup.ts are not used here.
 */

test.describe('AA04 - Secure session handling', () => {
  test('the session is an HttpOnly cookie, never readable by scripts or shown in the address', async ({ page, context }) => {
    await loginAs(page, 'manager');
    await page.goto('/management/categories');

    const session = (await context.cookies()).find(c => c.name === SESSION_COOKIE);
    expect(session, 'session cookie').toBeDefined();
    expect(session!.httpOnly).toBe(true);
    expect(session!.sameSite).toBe('Lax');

    const exposed = await page.evaluate(() => ({
      cookie: document.cookie,
      local: JSON.stringify(localStorage),
      session: JSON.stringify(sessionStorage)
    }));

    expect(exposed.cookie).not.toContain(SESSION_COOKIE);
    expect(exposed.local).not.toContain(session!.value);
    expect(exposed.session).not.toContain(session!.value);
    expect(page.url()).not.toContain(session!.value);
  });

  test('protected operations require a valid session', async ({ request }) => {
    const anonymous = await request.get('/api/users/me');
    expect(anonymous.status()).toBe(401);

    const forged = await request.get('/api/users/me', {
      headers: { cookie: `${SESSION_COOKIE}=not-a-valid-token` }
    });
    expect(forged.status()).toBe(401);
  });

  test('an invalid or expired session requires a new login before protected work continues', async ({ page, context }) => {
    await loginAs(page, 'manager');
    await page.goto('/management/categories');

    // Replace the session with an invalid one, as if it had expired.
    const session = (await context.cookies()).find(c => c.name === SESSION_COOKIE)!;
    await context.addCookies([{ ...session, value: 'expired-or-tampered' }]);

    await page.goto('/management/products');

    await expect(page).toHaveURL(/\/login\?returnUrl=%2Fmanagement%2Fproducts/);
    await expect(page.locator('main')).not.toContainText('Products');
  });

  test('after logout the ended session cannot be reused', async ({ page, context, request }) => {
    await loginAs(page, 'manager');
    await page.goto('/management');

    const session = (await context.cookies()).find(c => c.name === SESSION_COOKIE)!;
    const before = await request.get('/api/users/me', {
      headers: { cookie: `${SESSION_COOKIE}=${session.value}` }
    });
    expect(before.status()).toBe(200);

    await page.locator('button.profile-more').click();
    await page.locator('#profile-menu button.sign-out').click();
    await expect(page).toHaveURL(/127\.0\.0\.1:4200\/$/);

    expect((await context.cookies()).find(c => c.name === SESSION_COOKIE)).toBeUndefined();

    // Replaying the old token is refused: logout revokes it on the server.
    const replay = await request.get('/api/users/me', {
      headers: { cookie: `${SESSION_COOKIE}=${session.value}` }
    });
    expect(replay.status()).toBe(401);
  });

  test('going back after logout does not reveal protected information', async ({ page }) => {
    await loginAs(page, 'manager');
    await page.goto('/management/categories');
    await expect(page.locator('main#main-content h1')).toHaveText('Categories');

    await page.locator('button.profile-more').click();
    await page.locator('#profile-menu button.sign-out').click();
    await expect(page).toHaveURL(/127\.0\.0\.1:4200\/$/);

    await page.goBack();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('aside.sidebar')).toHaveCount(0);
  });

  test('a Customer session ends the same way from the customer area', async ({ page, context }) => {
    await loginAs(page, 'customer');
    await page.goto('/account');
    await expect(page).toHaveURL(/\/account/);

    await context.clearCookies();
    await page.goto('/account/orders');

    await expect(page).toHaveURL(/\/login\?returnUrl=/);
  });
});
