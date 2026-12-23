import type { IconName } from '../../shared/ui/icon/icon';
import type { Permission } from './permissions';

export type ManagementRole =
  | 'manager'
  | 'staff'
  | 'administrator';

// Order used wherever the management roles are listed (e.g. the permission
// matrix of the roles page).
export const MANAGEMENT_ROLES: readonly ManagementRole[] = [
  'administrator',
  'manager',
  'staff'
];

export type ManagementPage =
  | 'dashboard'
  | 'settings'
  | 'customers'
  | 'categories'
  | 'allergens'
  | 'products'
  | 'pizza-sizes'
  | 'pizza-component-types'
  | 'stock'
  | 'catalogue'
  | 'product-info'
  | 'orders'
  | 'kitchen'
  | 'kitchen-config'
  | 'forecasts'
  | 'suppliers'
  | 'planning'
  | 'plan-timeline'
  | 'users'
  | 'roles'
  | 'invitations'
  | 'privacy-requests'
  | 'shared-resources';

export interface ManagementPageDefinition {
  page: ManagementPage;
  // Route segment under /management ('' for the dashboard).
  route: string;
  labelKey: string;
  icon: IconName;
  // Base-role permissions of WEB03, Table 1.
  roles: readonly ManagementRole[];
  // AA08: permission of the operational matrix the page requires. When set,
  // `roles` must be exactly the management roles that hold it
  // (management-pages.spec.ts).
  permission?: Permission;
  // Reached from the profile menu instead of the sidebar (e.g. settings).
  hiddenFromNavigation?: boolean;
}

export interface ManagementPageGroup {
  titleKey: string;
  pages: readonly ManagementPageDefinition[];
}

// Single source of truth for the management area: the access guard, the
// sidebar navigation, the dashboard shortcuts and the permission matrix of
// the roles page all read this table, so they cannot drift apart.
// Each route in management.routes.ts declares the same page in
// `data.managementPage` (checked by management-pages.spec.ts).
export const MANAGEMENT_PAGE_GROUPS: readonly ManagementPageGroup[] = [
  {
    titleKey: 'management.navigation.overview',
    pages: [
      { page: 'dashboard', route: '', labelKey: 'management.navigation.dashboard', icon: 'dashboard', roles: ['manager', 'staff', 'administrator'] },
      { page: 'settings', route: 'settings', labelKey: 'management.navigation.settings', icon: 'settings', roles: ['manager', 'staff', 'administrator'], hiddenFromNavigation: true }
    ]
  },
  {
    // Configured first and rarely changed: products depend on them.
    titleKey: 'management.navigation.baseData',
    pages: [
      { page: 'categories', route: 'categories', labelKey: 'management.navigation.categories', icon: 'grid', roles: ['manager'], permission: 'MANAGE_CATALOGUE' },
      { page: 'allergens', route: 'allergens', labelKey: 'management.navigation.allergens', icon: 'alert', roles: ['manager'], permission: 'MANAGE_CATALOGUE' },
      { page: 'pizza-component-types', route: 'pizza-component-types', labelKey: 'management.navigation.pizzaComponentTypes', icon: 'layers', roles: ['manager'], permission: 'MANAGE_CATALOGUE' },
      { page: 'pizza-sizes', route: 'pizza-sizes', labelKey: 'management.navigation.pizzaSizes', icon: 'ruler', roles: ['manager'], permission: 'MANAGE_CATALOGUE' }
    ]
  },
  {
    // What is sold: products (including predefined pizzas) and how the
    // catalogue presents them.
    titleKey: 'management.navigation.productsMenu',
    pages: [
      { page: 'products', route: 'products', labelKey: 'management.navigation.products', icon: 'box', roles: ['manager'], permission: 'MANAGE_CATALOGUE' },
      { page: 'catalogue', route: 'catalogue', labelKey: 'management.navigation.sellableCatalogue', icon: 'book', roles: ['manager', 'staff'] },
      // Opened from the catalogue ("Details"): no entry of its own in the menu.
      { page: 'product-info', route: 'product-info', labelKey: 'management.navigation.productInformation', icon: 'info', roles: ['manager', 'staff'], hiddenFromNavigation: true }
    ]
  },
  {
    // Day-to-day work.
    titleKey: 'management.navigation.operations',
    pages: [
      { page: 'stock', route: 'stock', labelKey: 'management.navigation.stock', icon: 'stock', roles: ['manager'] },
      { page: 'customers', route: 'customers', labelKey: 'management.navigation.customers', icon: 'users', roles: ['manager'] }
    ]
  },
  {
    titleKey: 'management.navigation.kitchen',
    pages: [
      // WEB08 (internal): the orders and pizzas the kitchen works on.
      { page: 'orders', route: 'orders', labelKey: 'management.navigation.orderQueue', icon: 'receipt', roles: ['manager', 'staff'], permission: 'VIEW_ORDERS_AND_QUEUE' },
      { page: 'kitchen', route: 'kitchen', labelKey: 'management.navigation.kitchenViewer', icon: 'monitor', roles: ['manager', 'staff'], permission: 'VIEW_KITCHEN_VIEWER' },
      { page: 'kitchen-config', route: 'kitchen-config', labelKey: 'management.navigation.kitchenConfigurations', icon: 'settings', roles: ['manager'], permission: 'MANAGE_KITCHEN_RESOURCES' }
    ]
  },
  {
    titleKey: 'management.navigation.planningIntelligence',
    pages: [
      { page: 'forecasts', route: 'forecasts', labelKey: 'management.navigation.consumptionForecasts', icon: 'chart', roles: ['manager'] },
      { page: 'suppliers', route: 'suppliers', labelKey: 'management.navigation.supplierScenarios', icon: 'truck', roles: ['manager'] },
      { page: 'planning', route: 'planning', labelKey: 'management.navigation.bomRequirements', icon: 'list', roles: ['manager'] },
      // WEB11: plan data and timeline (ADR-0036).
      { page: 'plan-timeline', route: 'plan-timeline', labelKey: 'management.navigation.planTimeline', icon: 'chart', roles: ['manager'], permission: 'MANAGE_PREPARATION_PLANS' }
    ]
  },
  {
    titleKey: 'management.navigation.administration',
    pages: [
      { page: 'users', route: 'users', labelKey: 'management.navigation.userAccounts', icon: 'users', roles: ['administrator'], permission: 'MANAGE_ACCOUNTS' },
      { page: 'roles', route: 'roles', labelKey: 'management.navigation.rolesPermissions', icon: 'shield', roles: ['administrator'], permission: 'MANAGE_ACCOUNTS' },
      { page: 'invitations', route: 'invitations', labelKey: 'management.navigation.activationInvitations', icon: 'mail', roles: ['administrator'], permission: 'MANAGE_ACCOUNTS' },
      { page: 'privacy-requests', route: 'privacy-requests', labelKey: 'management.navigation.dataProtectionRequests', icon: 'lock', roles: ['administrator'], permission: 'HANDLE_PRIVACY_REQUESTS' }
    ]
  },
  {
    titleKey: 'management.navigation.sharedResourcesSection',
    pages: [
      { page: 'shared-resources', route: 'shared-resources', labelKey: 'management.navigation.sharedResources', icon: 'folder', roles: ['manager', 'staff', 'administrator'] }
    ]
  }
];

const PAGES = new Map<ManagementPage, ManagementPageDefinition>(
  MANAGEMENT_PAGE_GROUPS.flatMap(group => group.pages).map(definition => [definition.page, definition])
);

export function managementPage(page: ManagementPage): ManagementPageDefinition {
  // Every ManagementPage is listed above; the type guarantees the lookup.
  return PAGES.get(page)!;
}

export function managementPagePath(page: ManagementPage): string {
  const { route } = managementPage(page);
  return route ? `/management/${route}` : '/management';
}
