import { test, expect, Page } from '@playwright/test';

import { SESSION_COOKIE } from './support/login';

/**
 * AA02 - External Identity Provider Integration (Google, OpenID Connect).
 *
 * The real Google sign-in page is never reached: the redirect to Google is
 * intercepted and checked, and the return to the application is simulated by
 * calling the real callback with Google's error responses. A successful Google
 * login needs a real Google account and is demonstrated manually.
 */

const GOOGLE_AUTHORIZE = /^https:\/\/accounts\.google\.com\//;

/** Clicks "Continue with Google" and returns the authorization request sent to Google. */
async function startGoogleLogin(page: Page): Promise<URL> {
  let authorization: URL | undefined;

  // Playwright does not route the request that follows a redirect, so the
  // back end's redirect is read here and Google itself is never contacted.
  await page.route('**/api/auth/google', async route => {
    const response = await route.fetch({ maxRedirects: 0 });
    const location = response.headers()['location'] ?? '';

    if (!GOOGLE_AUTHORIZE.test(location)) {
      return route.fulfill({ response });
    }

    authorization = new URL(location);

    return route.fulfill({
      status: 200,
      // Keeps the sign-in flow cookie (state, nonce, PKCE verifier).
      headers: { ...response.headers(), 'content-type': 'text/html', location: '' },
      body: '<h1>Google (stub)</h1>'
    });
  });

  await page.goto('/login');
  await page.locator('button.google-button').click();
  await expect(page.getByRole('heading', { name: 'Google (stub)' })).toBeVisible();

  expect(authorization, 'redirect to Google').toBeDefined();
  return authorization!;
}

async function expectNoSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  expect(cookies.find(c => c.name === SESSION_COOKIE)).toBeUndefined();

  const me = await page.request.get('/api/users/me');
  expect(me.status()).toBe(401);
}

test.describe('AA02 - External identity provider', () => {
  test('the login page offers Google in addition to local authentication', async ({ page }) => {
    await page.goto('/login');

    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.locator('button.google-button')).toBeVisible();
    await expect(page.locator('button.google-button')).toBeEnabled();
  });

  test('choosing Google sends the user to Google with an OpenID Connect authorization request', async ({ page }) => {
    const authorization = await startGoogleLogin(page);
    const params = authorization.searchParams;

    expect(params.get('response_type')).toBe('code');
    expect(params.get('scope')?.split(' ')).toContain('openid');
    expect(params.get('client_id')).toBeTruthy();
    expect(params.get('redirect_uri')).toMatch(/\/api\/auth\/google\/callback$/);
    expect(params.get('state')).toBeTruthy();
    expect(params.get('nonce')).toBeTruthy();
    expect(params.get('code_challenge')).toBeTruthy();
    expect(params.get('code_challenge_method')).toBe('S256');

    // The application never asks for the Google password.
    await page.goto('/login');
    await expect(page.locator('form.login-form')).not.toContainText('Google password');
  });

  test('cancelling at Google returns to the login page with feedback and no session', async ({ page }) => {
    const authorization = await startGoogleLogin(page);
    const state = authorization.searchParams.get('state')!;

    await page.goto(`/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(state)}`);

    await expect(page).toHaveURL(/\/login\?error=google_login_cancelled/);
    await expect(page.locator('.google-error-message[role="alert"]')).toContainText(
      'You cancelled the Google sign-in. No session was started.'
    );
    await expectNoSession(page);
  });

  test('a forged or failed Google response does not grant access', async ({ page }) => {
    await startGoogleLogin(page);

    // Wrong state and an invented code: the callback must refuse it.
    await page.goto('/api/auth/google/callback?code=forged-code&state=forged-state');

    await expect(page).toHaveURL(/\/login\?error=google_auth_failed/);
    await expect(page.locator('.google-error-message[role="alert"]')).toContainText(
      'Could not sign in with Google. Please try again.'
    );
    await expectNoSession(page);
  });

  test('a callback without a started sign-in is refused', async ({ page }) => {
    await page.goto('/api/auth/google/callback?code=x&state=y');

    await expect(page).toHaveURL(/\/login\?error=/);
    await expect(page.locator('.google-error-message[role="alert"]')).toBeVisible();
    await expectNoSession(page);
  });
});
