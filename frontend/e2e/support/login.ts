import { expect, Page } from '@playwright/test';

import { account, Role } from './env';

/** Local login through the real login page (AA01). */
export async function loginAs(page: Page, role: Role): Promise<void> {
  const { email, password } = account(role);

  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('form.login-form button[type="submit"]').click();

  await expect(page).not.toHaveURL(/\/login(\?|$)/);
}

export const SESSION_COOKIE = 'laprizza_session';
