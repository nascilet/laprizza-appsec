import { test, expect, Page, Locator } from '@playwright/test';

import { storageStateFor } from './support/env';

/**
 * WEB05 - Sprint 1 Business Management Pages (Leticia's pages):
 * categories, allergens, pizza component types, products, predefined pizzas
 * and the sellable catalogue.
 *
 * The E2E database persists between runs, so every record gets a unique
 * suffix. The tests in this file build on each other (a pizza needs a
 * category, an allergen, a component type and a component), so they run in
 * order.
 */

const RUN = Date.now().toString(36).toUpperCase();
const name = (label: string) => `E2E ${label} ${RUN}`;
// Assembly orders must be unique: one per run, away from the real ones.
const ASSEMBLY_ORDER = String(1000 + (Date.now() % 900000));

const NAMES = {
  ingredients: name('Ingredients'),
  pizzas: name('Pizzas'),
  drinks: name('Drinks'),
  allergen: name('Allergen'),
  componentType: name('Cheese'),
  component: name('Mozzarella'),
  drink: name('Lemonade'),
  pizza: name('Margherita')
};

/** Success message of the feedback outlet (role="status"). */
function success(page: Page): Locator {
  return page.locator('.feedback-outlet [role="status"]').last();
}

function confirmDialog(page: Page): Locator {
  return page.getByRole('alertdialog');
}

function row(page: Page, text: string): Locator {
  return page.locator('tbody tr', { hasText: text });
}

test.describe.configure({ mode: 'serial' });

test.describe('WEB05 - Business management pages', () => {
  test.use({ storageState: storageStateFor('manager') });

  test.describe('product categories', () => {
    test('required fields are validated next to the field', async ({ page }) => {
      await page.goto('/management/categories');

      await page.locator('form.card button[type="submit"]').click();

      await expect(page.locator('#category-name')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#category-name-error')).toBeVisible();
      await expect(success(page)).toHaveCount(0);
    });

    test('create, edit and search; the list shows the saved state', async ({ page }) => {
      await page.goto('/management/categories');

      for (const [label, forPizzas] of [
        [NAMES.ingredients, false],
        [NAMES.pizzas, true],
        [NAMES.drinks, false]
      ] as const) {
        await page.locator('#category-name').fill(label);
        await page.locator('#category-description').fill('Created by the E2E tests');
        if (forPizzas) await page.locator('input[formcontrolname="forPredefinedPizzas"]').check();
        await page.locator('form.card button[type="submit"]').click();

        await expect(success(page)).toContainText(label);
        await expect(row(page, label)).toBeVisible();
      }

      await expect(row(page, NAMES.pizzas).locator('.badge.success')).toBeVisible();

      // Edit in its own row: the row is filled, and the list refreshes after saving.
      await row(page, NAMES.drinks).getByRole('button', { name: 'Edit' }).click();
      const editing = page.locator('tbody tr.editing-row');
      await expect(editing.locator('input[id^="edit-name-"]')).toHaveValue(NAMES.drinks);
      await editing.locator('input[id^="edit-description-"]').fill('Cold drinks');
      await editing.getByRole('button', { name: 'Save' }).click();

      await expect(success(page)).toBeVisible();
      await expect(row(page, NAMES.drinks)).toContainText('Cold drinks');

      // Search, and an explained empty result.
      await page.locator('#category-search').fill(`nothing-matches-${RUN}`);
      await page.locator('#category-search').press('Enter');
      await expect(page.locator('.empty-state')).toContainText(`nothing-matches-${RUN}`);

      await page.locator('.empty-state').getByRole('button').click();
      await expect(row(page, NAMES.ingredients)).toBeVisible();
    });

    test('a duplicate name is rejected and the input is kept', async ({ page }) => {
      await page.goto('/management/categories');

      await page.locator('#category-name').fill(NAMES.ingredients);
      await page.locator('form.card button[type="submit"]').click();

      await expect(page.locator('form.card [role="alert"]')).toBeVisible();
      await expect(page.locator('#category-name')).toHaveValue(NAMES.ingredients);
    });
  });

  test.describe('allergens', () => {
    test('create, rename and delete with confirmation', async ({ page }) => {
      await page.goto('/management/allergens');

      await page.locator('#allergen-name').fill(NAMES.allergen);
      await page.locator('form.card button[type="submit"]').first().click();
      await expect(success(page)).toContainText(NAMES.allergen);
      await expect(row(page, NAMES.allergen)).toBeVisible();

      // Temporary allergen used only to test rename and delete.
      const temporary = name('Temp allergen');
      await page.locator('#allergen-name').fill(temporary);
      await page.locator('form.card button[type="submit"]').first().click();
      await expect(row(page, temporary)).toBeVisible();

      await row(page, temporary).getByRole('button', { name: 'Rename' }).click();
      const renamed = `${temporary} renamed`;
      await page.locator('tbody input[id^="rename-"]').fill(renamed);
      await page.locator('tbody form button[type="submit"]').click();
      await expect(row(page, renamed)).toBeVisible();

      // Cancelling the confirmation keeps the record.
      await row(page, renamed).getByRole('button', { name: 'Delete' }).click();
      await expect(confirmDialog(page)).toContainText(renamed);
      await confirmDialog(page).getByRole('button', { name: 'Cancel' }).click();
      await expect(row(page, renamed)).toBeVisible();

      // Confirming deletes it and the list refreshes.
      await row(page, renamed).getByRole('button', { name: 'Delete' }).click();
      await confirmDialog(page).locator('button.danger').click();
      await expect(success(page)).toBeVisible();
      await expect(row(page, renamed)).toHaveCount(0);
    });
  });

  test.describe('pizza component types', () => {
    test('validates the component limits and creates a type', async ({ page }) => {
      await page.goto('/management/pizza-component-types');

      await page.locator('#type-name').fill(NAMES.componentType);
      await page.locator('#type-order').fill(ASSEMBLY_ORDER);
      await page.locator('#type-min').fill('3');
      await page.locator('#type-max').fill('1');
      await page.locator('form.card button[type="submit"]').first().click();

      // Minimum above maximum is not accepted.
      await expect(success(page)).toHaveCount(0);
      await expect(page.locator('form.card .field-error, form.card [role="alert"]').first()).toBeVisible();

      await page.locator('#type-min').fill('0');
      await page.locator('#type-max').fill('2');
      await page.locator('form.card button[type="submit"]').first().click();

      await expect(success(page)).toContainText(NAMES.componentType);
      await expect(row(page, NAMES.componentType)).toBeVisible();
    });
  });

  test.describe('products and predefined pizzas', () => {
    test('a sellable product shows its allergens and can be deactivated with confirmation', async ({ page }) => {
      await page.goto('/management/products');
      // The product form opens over the list.
      await page.getByTestId('new-product').click();

      await page.locator('#product-name').fill(NAMES.drink);
      await page.locator('#product-category').selectOption({ label: NAMES.drinks });
      await page.locator('#product-description').fill('Fresh lemonade');
      await page.locator('label.checkbox.chip', { hasText: NAMES.allergen }).locator('input').check();
      await page.locator('input[formcontrolname="isSellable"]').check();
      await page.locator('#product-price').fill('2.50');
      await page.locator('form.card button[type="submit"]').first().click();

      await expect(success(page)).toContainText(NAMES.drink);

      await page.locator('#filter-name').fill(NAMES.drink);
      await page.locator('#filter-name').press('Enter');

      const drink = row(page, NAMES.drink);
      await expect(drink).toContainText('2.50 €');
      await expect(drink).toContainText(NAMES.allergen);
    });

    test('a pizza component is created with its type and allergen', async ({ page }) => {
      await page.goto('/management/products');
      // The product form opens over the list.
      await page.getByTestId('new-product').click();

      await page.locator('#product-name').fill(NAMES.component);
      await page.locator('#product-category').selectOption({ label: NAMES.ingredients });
      await page.locator('#product-description').fill('Cheese for pizzas');
      await page.locator('label.checkbox.chip', { hasText: NAMES.allergen }).locator('input').check();
      // An ingredient is not sold on its own ("Sellable" starts checked).
      await page.locator('input[formcontrolname="isSellable"]').uncheck();
      await page.locator('input[formcontrolname="isPizzaComponent"]').check();
      await page.locator('#product-component-type').selectOption({ label: NAMES.componentType });
      await page.locator('form.card button[type="submit"]').first().click();

      await expect(success(page)).toContainText(NAMES.component);
    });

    test('a predefined pizza takes its allergens from its components', async ({ page }) => {
      await page.goto('/management/products');
      // The product form opens over the list.
      await page.getByTestId('new-product').click();

      await page.locator('#product-name').fill(NAMES.pizza);
      await page.locator('#product-category').selectOption({ label: NAMES.pizzas });
      await page.locator('#product-description').fill('Tomato and mozzarella');

      const components = page.getByRole('group', { name: 'Components' });
      await components.getByRole('checkbox', { name: NAMES.component }).check();

      // Satisfy the minimum of every other category, e.g. "Base Dough (min. 1, max. 1)".
      for (const group of await components.getByRole('group').all()) {
        const minimum = Number(/min\. (\d+)/.exec((await group.textContent()) ?? '')?.[1] ?? 0);
        const checkboxes = group.getByRole('checkbox');

        for (let i = 0; i < minimum; i++) {
          if (!(await checkboxes.nth(i).isChecked())) await checkboxes.nth(i).check();
        }
      }

      await page.locator('form.card button[type="submit"]').first().click();

      await expect(success(page)).toContainText(NAMES.pizza);

      await page.locator('#filter-name').fill(NAMES.pizza);
      await page.locator('#filter-name').press('Enter');

      const pizza = row(page, NAMES.pizza);
      await expect(pizza.locator('.badge').first()).toBeVisible();
      await expect(pizza).toContainText(NAMES.allergen);
    });

    test('deactivating asks for confirmation and the state is refreshed', async ({ page }) => {
      await page.goto('/management/products');
      await page.locator('#filter-name').fill(NAMES.drink);
      await page.locator('#filter-name').press('Enter');

      const drink = row(page, NAMES.drink);
      await drink.getByRole('button', { name: 'Deactivate' }).click();

      await expect(confirmDialog(page)).toContainText(NAMES.drink);
      await confirmDialog(page).locator('button.danger').click();

      await expect(success(page)).toBeVisible();
      await expect(drink.locator('.badge.danger')).toBeVisible();
    });
  });

  test.describe('sellable catalogue', () => {
    test('lists sellable products with their allergens and explains empty results', async ({ page }) => {
      // Each search waits for its own response before the next action, as a
      // user would; overlapping searches are covered by the unit test.
      const searchFor = async (term: string) => {
        const response = page.waitForResponse(
          r => r.url().includes('/api/') && r.url().includes(encodeURIComponent(term))
        );
        await page.locator('#catalogue-name').fill(term);
        await page.locator('#catalogue-name').press('Enter');
        await response;
      };

      const initial = page.waitForResponse(r => r.url().includes('/api/catalogue'));
      await page.goto('/management/catalogue');
      await initial;

      await searchFor(NAMES.pizza);

      const entry = page.locator('article, .catalogue-entry, li', { hasText: NAMES.pizza }).first();
      await expect(entry).toBeVisible();
      await expect(entry).toContainText(NAMES.allergen);

      await searchFor(`nothing-matches-${RUN}`);
      await expect(page.locator('.empty-state')).toBeVisible();
    });
  });
});

test.describe('WEB05 - actions follow the user permissions', () => {
  test('Staff can consult the catalogue but not manage categories', async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStateFor('staff') });
    const page = await context.newPage();

    await page.goto('/management/catalogue');
    await expect(page.locator('main#main-content h1')).toBeVisible();
    await expect(page.locator('nav.sidebar-nav a[href="/management/categories"]')).toHaveCount(0);

    await page.goto('/management/categories');
    await expect(page).toHaveURL(/\/access-denied/);

    await context.close();
  });

  test('a Customer cannot open the management pages', async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStateFor('customer') });
    const page = await context.newPage();

    await page.goto('/management/products');
    await expect(page).toHaveURL(/\/access-denied/);
    await expect(page.locator('body')).not.toContainText('Created by the E2E tests');

    await context.close();
  });
});
