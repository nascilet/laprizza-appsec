import { Route } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { MANAGEMENT_ROUTES } from '../../features/management/management.routes';
import {
  MANAGEMENT_PAGE_GROUPS,
  managementPage,
  managementPagePath,
  type ManagementPage
} from './management-pages';
import { managementRolesWith } from './permissions';

const definitions = MANAGEMENT_PAGE_GROUPS.flatMap(group => group.pages);

function routeFor(page: ManagementPage): Route | undefined {
  return MANAGEMENT_ROUTES.find(route => route.data?.['managementPage'] === page);
}

describe('management page registry', () => {
  it('should list each page once', () => {
    const pages = definitions.map(definition => definition.page);

    expect(new Set(pages).size).toBe(pages.length);
  });

  // AA08: a page tied to the operational permission matrix is open to exactly
  // the management roles that hold the permission.
  it('should match the permission matrix for pages that declare a permission', () => {
    definitions
      .filter(definition => definition.permission)
      .forEach(definition => {
        expect([...definition.roles].sort(), definition.page)
          .toEqual(managementRolesWith(definition.permission!).sort());
      });
  });

  it('should give every page at least one role', () => {
    definitions.forEach(definition => {
      expect(definition.roles.length, definition.page).toBeGreaterThan(0);
    });
  });

  it('should have a route for every page, declaring the same page and path', () => {
    definitions.forEach(definition => {
      const route = routeFor(definition.page);

      expect(route, definition.page).toBeDefined();
      expect(route?.path).toBe(definition.route);
    });
  });

  it('should list every page that a route protects', () => {
    MANAGEMENT_ROUTES
      .map(route => route.data?.['managementPage'] as ManagementPage | undefined)
      .filter((page): page is ManagementPage => page !== undefined)
      .forEach(page => {
        expect(definitions.some(definition => definition.page === page), page).toBe(true);
      });
  });

  it('should build the links under /management', () => {
    expect(managementPagePath('dashboard')).toBe('/management');
    expect(managementPagePath('pizza-sizes')).toBe('/management/pizza-sizes');
    expect(managementPage('kitchen-config').roles).toEqual(['manager']);
  });
});
