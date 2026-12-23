# LaPrizza Frontend

## Overview

The LaPrizza frontend is a **Single-Page Application (SPA)** developed with Angular 22 and TypeScript as part of the 5th Semester Integrative Project at ISEP.

It provides the customer-facing area, the customer account, and the management portal for the Manager, Restaurant Staff, and Administrator roles. It consumes the Express REST API through Angular `HttpClient` services.

## Technologies

- **Angular 22** and TypeScript (standalone components, signals)
- **Angular Router**: client-side navigation, lazy-loaded routes, and route guards
- **Angular HttpClient**: REST API communication
- **Transloco**: English and Portuguese translations (`public/i18n/en.json`, `public/i18n/pt.json`)
- **SCSS**: component and global styling
- **Three.js**: 3D kitchen visualization
- **GSAP**: Home page animations
- **Vitest**: unit and component tests
- **Playwright**: end-to-end tests

## Prerequisites

- Node.js compatible with Angular 22
- npm
- The LaPrizza backend running locally (for API calls)

## Installation and Development

From the repository root:

```bash
cd frontend
npm ci
npm start
```

The application is available at **http://localhost:4200** and reloads when source files change.

During development, `proxy.conf.json` forwards every request starting with `/api` to the backend at **http://localhost:3000**, so the backend must be started separately. In the containers, Nginx serves the build and proxies `/api` to the backend (see `nginx.conf`).

No credentials or environment secrets are stored in the frontend: authentication uses the backend session cookie, and the CSRF token is added to state-changing requests by `core/auth/csrf.interceptor.ts`.

## Project Structure

The application follows the component-based, feature-oriented architecture of [ADR-0011](../docs/architecture/adr/0011-frontend-component-architecture.md). The top-level folders correspond to the modules of the [Module Decomposition View](../docs/architecture/views/05-module-decomposition.md).

```text
src/app/
├── core/                    Application-wide services (no UI)
│   ├── api/                 Backend health check
│   ├── auth/                AuthService, registration, activation, password recovery,
│   │                        CSRF interceptor, guards, role table (role-access.ts)
│   ├── feedback/            Success/error feedback, confirmation, API error mapping
│   └── i18n/                Language preference and Transloco loader
├── features/                One folder per functional area
│   ├── account/             Customer account area (/account)
│   │   ├── pages/           Overview, personal information, dietary restrictions,
│   │   │                    privacy and consents, orders, security
│   │   ├── components/      Components shared by the account pages
│   │   └── services/        CustomerAccountService
│   ├── auth/                Login, registration, activation, password recovery
│   ├── home/                Public home page
│   ├── kitchen/             3D kitchen viewer (VIS)
│   │   ├── pages/           KitchenViewer component
│   │   ├── rendering/       Three.js only: scene, equipment, layout, lighting, materials
│   │   ├── services/        Active kitchen configuration from the backend
│   │   └── models/          Kitchen configuration JSON types
│   ├── management/          Management portal (/management)
│   │   ├── <feature>/       e.g. products/, stock/, customers/, users/
│   │   │   ├── <feature>-page/          Page component (.ts, .html, .scss, specs)
│   │   │   └── <feature>.service.ts     Data access for that feature
│   │   ├── reference-data/  Read-only lists shared by several management pages
│   │   ├── dashboard/       Role-specific dashboard
│   │   ├── placeholder/     Page shown for features not implemented yet
│   │   ├── styles/          Shared management page styles
│   │   └── management.routes.ts
│   └── shared-resources/    Shared resource folder (SYS04)
├── layout/                  Customer and management layouts
├── shared/                  Reusable UI (confirm dialog, feedback, field error,
│                            loading indicator), form validators, typography
├── app.config.ts            Providers
└── app.routes.ts            Top-level routes
```

### Conventions

- **API calls only in services.** Components never inject `HttpClient`; they call a service in `core/` (shared) or in their feature (ADR-0011).
- **One folder per management feature**, holding its page folder and its service.
- **Three.js code lives in `features/kitchen/rendering/`** and does not call the backend (ADR-0012).
- **Access control.** `app.routes.ts` registers `managementGuard` as `canActivateChild` of `/management`, so it runs on every navigation inside the portal. Each route declares `data.managementPage`, and the guard applies the role table in `core/auth/role-access.ts` (WEB03, Table 1). The account area uses `authGuard` and `customerAccessGuard`. The backend always enforces authorization as well (AA05).
- **Translations.** Every visible text uses a Transloco key that exists in both `en.json` and `pt.json`.
- **Styles.**
  - *Management pages* share `management/styles/_management-page.scss`. It is included once, in `src/styles.scss`, and every rule is nested under `.management-page`. To use it, put `class="management-page"` on the root element of the page template; the page's own `.scss` holds only what is specific to it. Pages with their own design (users, roles, invitations, kitchen configurations, dashboard, placeholder) do not use it.
  - *Account and auth pages* `@use` their feature partial (`account/styles`, `auth/styles`). Those partials are compiled into each page that uses them.
  - The component style budget in `angular.json` is 8 kB (warning) and 12 kB (error), because several pages with their own design (shared resources, kitchen configurations, users) are between 6 and 8 kB on their own.

## Implemented Features

### Customer area

- Home page, login (local and Google), registration, account activation, and password recovery.
- Account area: personal information, dietary restrictions, privacy and consents (marketing consent, GDP01), and account security.
- English/Portuguese language selection kept during navigation.

### Management portal

- Role-based navigation and dashboards for Manager, Staff, and Administrator.
- Customers, products and size configurations, pizza sizes, predefined pizzas, stock, and sellable catalogue (WEB05).
- Kitchen configurations (WEB06) and 3D kitchen viewer (VIS01–VIS07).
- Users, roles, and activation invitations (AA06).
- Shared resources (SYS04).

### Not implemented yet (placeholder pages)

Categories, allergens, product information, consumption forecasts, supplier scenarios, BOM/requirements planning, and data-protection requests.

## Testing and Build

```bash
npm test -- --watch=false   # unit and component tests (Vitest)
npm run test:e2e            # end-to-end tests (Playwright)
npm run build               # production build
```

The production output directory is defined in `angular.json`.

## Architecture Documentation

- [ADR-0010: Frontend SPA](../docs/architecture/adr/0010-frontend-spa.md)
- [ADR-0011: Component-Based Frontend Architecture](../docs/architecture/adr/0011-frontend-component-architecture.md)
- [ADR-0012: Three.js Integration](../docs/architecture/adr/0012-threejs-integration.md)
- Frontend component views in [`docs/architecture/views/`](../docs/architecture/views/)
- User stories: [VIS01](../docs/user-stories/VIS/VIS01/README.md), [WEB06](../docs/user-stories/WEB/WEB06/README.md)
