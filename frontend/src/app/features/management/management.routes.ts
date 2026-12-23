import { Routes } from '@angular/router';

import { ManagementDashboard } from './dashboard/dashboard-page/dashboard-page';

// Access is checked once per navigation by the managementGuard registered as
// canActivateChild on the parent route (app.routes.ts). Each route declares
// its page in `data.managementPage`, and the guard applies the role table
// in core/auth/management-pages.ts (WEB03, Table 1).

export const MANAGEMENT_ROUTES: Routes = [
  {
    path: '',
    component: ManagementDashboard,
    pathMatch: 'full',
    data: { managementPage: 'dashboard' }
  },
  {
    // Own account settings, opened from the profile menu (all management roles).
    path: 'settings',
    data: { managementPage: 'settings' },
    loadComponent: () =>
      import('./settings/settings-page/settings-page')
        .then(m => m.SettingsPage)
  },
  {
    path: 'users',
    data: { managementPage: 'users' },
    loadComponent: () =>
      import('./users/users-page/users-page')
        .then(m => m.Users)
  },
  {
    path: 'roles',
    data: { managementPage: 'roles' },
    loadComponent: () =>
      import('./roles/roles-page/roles-page')
        .then(m => m.Roles)
  },
  {
    path: 'invitations',
    data: { managementPage: 'invitations' },
    loadComponent: () =>
      import('./invitations/invitations-page/invitations-page')
        .then(m => m.Invitations)
  },
  {
    path: 'customers',
    data: { managementPage: 'customers' },
    loadComponent: () =>
      import('./customers/customers-page/customers-page')
        .then(m => m.Customers)
  },
  {
    path: 'pizza-sizes',
    data: { managementPage: 'pizza-sizes' },
    loadComponent: () =>
      import('./pizza-sizes/pizza-sizes-page/pizza-sizes-page')
        .then(m => m.PizzaSizesPage)
  },
  {
    path: 'products',
    data: { managementPage: 'products' },
    loadComponent: () =>
      import('./products/products-page/products-page')
        .then(m => m.ProductsPage)
  },
  {
    path: 'products/:id/sizes',
    data: { managementPage: 'products' },
    loadComponent: () =>
      import('./products/product-sizes-page/product-sizes-page')
        .then(m => m.ProductSizesPage)
  },
  {
    path: 'stock',
    data: { managementPage: 'stock' },
    loadComponent: () =>
      import('./stock/stock-page/stock-page')
        .then(m => m.StockPage)
  },
  {
    path: 'catalogue',
    data: { managementPage: 'catalogue' },
    loadComponent: () =>
      import('./catalogue/catalogue-page/catalogue-page')
        .then(m => m.CataloguePage)
  },
  {
    // WEB08 (internal): order queue of the kitchen.
    path: 'orders',
    data: { managementPage: 'orders' },
    loadComponent: () =>
      import('./order-queue/order-queue-page/order-queue-page')
        .then(m => m.OrderQueuePage)
  },
  {
    path: 'kitchen',
    data: { managementPage: 'kitchen' },
    loadComponent: () =>
      import('../kitchen/pages/kitchen-viewer/kitchen-viewer')
        .then(m => m.KitchenViewer)
  },
  {
    path: 'kitchen-config',
    data: { managementPage: 'kitchen-config' },
    loadComponent: () =>
      import('./kitchen-configurations/kitchen-configurations-page/kitchen-configurations-page')
        .then(m => m.KitchenConfigurations)
  },
  {
    // SYS04: shared resource folder.
    path: 'shared-resources',
    data: { managementPage: 'shared-resources' },
    loadComponent: () =>
      import('../shared-resources/pages/shared-resources-page/shared-resources-page')
        .then(m => m.SharedResourcesPage)
  },
  {
    // BCK03
    path: 'categories',
    data: { managementPage: 'categories' },
    loadComponent: () =>
      import('./categories/categories-page/categories-page')
        .then(m => m.CategoriesPage)
  },
  {
    // BCK07
    path: 'pizza-component-types',
    data: { managementPage: 'pizza-component-types' },
    loadComponent: () =>
      import('./pizza-component-types/pizza-component-types-page/pizza-component-types-page')
        .then(m => m.PizzaComponentTypesPage)
  },
  {
    // BCK04
    path: 'allergens',
    data: { managementPage: 'allergens' },
    loadComponent: () =>
      import('./allergens/allergens-page/allergens-page')
        .then(m => m.AllergensPage)
  },
  {
    // BCK11: the product information now opens over the sellable catalogue;
    // the old address (and its ?id=) shows the catalogue with the details.
    path: 'product-info',
    data: { managementPage: 'product-info' },
    loadComponent: () =>
      import('./catalogue/catalogue-page/catalogue-page')
        .then(m => m.CataloguePage)
  },
  {
    // WEB07 / AI02: requirements planning of a consumption forecast.
    path: 'forecasts',
    data: { managementPage: 'forecasts' },
    loadComponent: () =>
      import('./forecasts/forecasts-page/forecasts-page')
        .then(m => m.ForecastsPage)
  },
  {
    // WEB07: supplier scenarios.
    path: 'suppliers',
    data: { managementPage: 'suppliers' },
    loadComponent: () =>
      import('./suppliers/suppliers-page/suppliers-page')
        .then(m => m.SuppliersPage)
  },
  {
    // AI01: Bill of Materials.
    path: 'planning',
    data: { managementPage: 'planning' },
    loadComponent: () =>
      import('./planning/planning-page/planning-page')
        .then(m => m.PlanningPage)
  },
  {
    // WEB11: plan data and timeline (ADR-0036).
    path: 'plan-timeline',
    data: { managementPage: 'plan-timeline' },
    loadComponent: () =>
      import('../preparation-planning/pages/plan-timeline-page/plan-timeline-page')
        .then(m => m.PlanTimelinePage)
  },
  {
    // GDP01–GDP03
    path: 'privacy-requests',
    data: { managementPage: 'privacy-requests' },
    loadComponent: () =>
      import('./privacy-requests/privacy-requests-page/privacy-requests-page')
        .then(m => m.PrivacyRequestsPage)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
