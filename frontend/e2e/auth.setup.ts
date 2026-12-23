import { test as setup } from '@playwright/test';

import { ROLES, storageStateFor } from './support/env';
import { loginAs } from './support/login';

/**
 * Logs in once per bootstrap account through the real login page (AA01) and
 * saves the session cookies, so the specs start already authenticated.
 * Specs that log out must log in again with loginAs(): logging out revokes
 * the session on the server and would break these saved ones.
 */
for (const role of ROLES) {
  setup(`authenticate as ${role}`, async ({ page }) => {
    await loginAs(page, role);
    await page.context().storageState({ path: storageStateFor(role) });
  });
}
