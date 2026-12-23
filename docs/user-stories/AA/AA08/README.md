# AA08 — Operational Permission Matrix and Enforcement

## 1. Description

As an Administrator, I want explicit permissions for the new operational capabilities, so that users access only authorized actions.

Sprint 3 adds client ordering, the preparation queue, kitchen resources, preparation planning, execution and the kitchen viewer. AA08 states who may use each of these capabilities, enforces it in every API and reflects it in the SPA. The Sprint 2 roles (Administrator, Manager, Staff, Customer) are extended explicitly through one permission matrix, never implicitly; unauthenticated Guests are the anonymous clients of the ordering workflow, not a stored role.

AA08 builds on AA03–AA05 (sessions, inactive accounts, role checks and security events) and on [ADR-0028](../../../architecture/adr/0028-order-access-for-guests-and-customers.md) (guest and customer order access, BCK12).

## 2. Acceptance Criteria

1. Permissions are documented and enforced in both the SPA and the APIs: the Manager manages plans, resources and catalogues; Restaurant Staff may assist with order preparation, consult kitchen work and record permitted progress. Order confirmation is the client's submission, not a staff approval.
2. Authenticated Customers and unauthenticated Guests may create, quote and submit their own pizza orders through the SPA. Account orders are bound to their owner; guest acknowledgements and later guest order access are bound to the originating session or a protected order-specific token. A delivery-marker code is not an access credential. Guests cannot access internal queues, planning, execution or the viewer. The Privacy Policy remains public. Data-subject exports and requests require ownership/identity checks; policy publication and request handling require explicitly authorized roles.
3. Administrator account management alone grants no restaurant-management rights; infrastructure administrators receive no automatic website role.
4. Role removal, inactive accounts and ownership checks are validated, including direct API calls and guessed identifiers; authenticated service identities are used for inter-service access.

## 3. Analysis

### 3.1 Permission Matrix

Each operational capability is one permission. The matrix is defined once in the back end (`backend/src/domain/user/Permission.js`), copied to the SPA (`frontend/src/app/core/auth/permission-matrix.json`) and documented below; `backend/test/architecture/PermissionMatrix.test.js` fails if the three differ.

`✔` grants the permission; `—` denies it. A user with several roles receives the union of their permissions.

<!-- permission-matrix:start -->
| Permission | Administrator | Manager | Staff | Customer | Guest | Capability |
|---|---|---|---|---|---|---|
| `VIEW_PUBLIC_CATALOGUE` | ✔ | ✔ | ✔ | ✔ | ✔ | Read the public catalogue |
| `VIEW_PRIVACY_POLICY` | ✔ | ✔ | ✔ | ✔ | ✔ | Read the Privacy Policy and its published versions |
| `SUBMIT_OWN_ORDER` | — | — | — | ✔ | ✔ | Create, quote and submit an own pizza order (the submission confirms it) |
| `VIEW_OWN_ORDER` | — | — | — | ✔ | ✔ | Read own orders: Customers by account, Guests by the order's access token |
| `VIEW_ORDERS_AND_QUEUE` | — | ✔ | ✔ | — | — | Read every order and the pizza preparation queue |
| `RELEASE_DELIVERY_MARKER` | — | ✔ | — | — | — | Release a delivery marker manually, with a reason |
| `MANAGE_CATALOGUE` | — | ✔ | — | — | — | Manage products, categories, allergens, component types, sizes and size configurations |
| `VIEW_KITCHEN_RESOURCES` | — | ✔ | ✔ | — | — | Read kitchen resources, availability, timing rules and preparation definitions |
| `MANAGE_KITCHEN_RESOURCES` | — | ✔ | — | — | — | Manage kitchen configurations, resource availability and timing rules |
| `MANAGE_PREPARATION_PLANS` | — | ✔ | — | — | — | Request, revise, save and activate preparation plans |
| `VIEW_ACTIVE_PLAN` | — | ✔ | ✔ | — | — | Read the active preparation plan |
| `RECORD_PREPARATION_PROGRESS` | — | ✔ | ✔ | — | — | Start executions and record activity progress and completion |
| `CORRECT_EXECUTION_RECORDS` | — | ✔ | — | — | — | Correct completed execution records, with a reason |
| `VIEW_KITCHEN_VIEWER` | — | ✔ | ✔ | — | — | Open the kitchen viewer with operational data |
| `MANAGE_ACCOUNTS` | ✔ | — | — | — | — | Manage user accounts, roles and invitations |
| `REQUEST_OWN_PERSONAL_DATA` | ✔ | ✔ | ✔ | ✔ | — | Export, rectify or erase own personal data |
| `HANDLE_PRIVACY_REQUESTS` | ✔ | — | — | — | — | Handle data-subject requests |
| `PUBLISH_PRIVACY_POLICY` | ✔ | — | — | — | — | Publish a new Privacy Policy version |
| `VIEW_SECURITY_EVENTS` | ✔ | — | — | — | — | Read the audit trail of logins, refusals and changes (AA09) |
<!-- permission-matrix:end -->

Notes on the matrix:

- **Order confirmation is the client's submission.** Managers, Staff and Administrators cannot submit orders in their own name; a person who is also a client uses an account with the Customer role.
- **Administrator.** Account management grants no restaurant-management permission: an Administrator alone cannot read orders, the queue, kitchen resources, plans or the viewer. Infrastructure administrators (ASIST) have server accounts only and receive no website role.
- **Guests** have only the public permissions and their own order. Internal queues, planning, execution and the viewer require Manager or Staff.
- **Privacy.** The Privacy Policy stays public. `REQUEST_OWN_PERSONAL_DATA`, `HANDLE_PRIVACY_REQUESTS` and `PUBLISH_PRIVACY_POLICY` are defined now so that GDP04 and GDP05 enforce them with the same guard; their endpoints belong to those stories. Data-subject requests always act on the session's own account.
- **Permissions of later stories.** `VIEW_ACTIVE_PLAN`, `RECORD_PREPARATION_PROGRESS` and `CORRECT_EXECUTION_RECORDS` cover BCK14 and BCK16–BCK18; their routes use the guard when they are added.

### 3.2 Enforcement of the Operational Endpoints

The Sprint 3 routes name the permission they require. The Sprint 1 and 2 management routes keep their role guards (AA05), which grant exactly the roles of `MANAGE_CATALOGUE` and `MANAGE_ACCOUNTS`; the API test checks them against the matrix.

| Endpoint | Permission |
|---|---|
| `POST /api/orders/quote`, `POST /api/orders` | `SUBMIT_OWN_ORDER` (public; a session without the Customer role gets `403`) |
| `GET /api/orders/{orderId}` | `VIEW_ORDERS_AND_QUEUE`, or `VIEW_OWN_ORDER` with ownership |
| `GET /api/customers/me/orders` | `VIEW_OWN_ORDER` (accounts) |
| `GET /api/orders`, `GET /api/preparation-queue/items` | `VIEW_ORDERS_AND_QUEUE` |
| `POST /api/delivery-markers/{markerCode}/release` | `RELEASE_DELIVERY_MARKER` |
| `GET /api/kitchen-resources`, `GET /api/preparation-timing-rules…` | `VIEW_KITCHEN_RESOURCES` |
| `POST /api/kitchen-resources/…/availability-changes…`, `POST /api/preparation-timing-rules…` | `MANAGE_KITCHEN_RESOURCES` |
| `GET /api/kitchen-configurations/active`, `GET /api/kitchen-configurations/{code}/revisions/{revision}` | `VIEW_KITCHEN_VIEWER` |
| Other `/api/kitchen-configurations` operations | `MANAGE_KITCHEN_RESOURCES` |
| `POST /api/planning/schedules` | `MANAGE_PREPARATION_PLANS` |
| Catalogue management routes | `MANAGE_CATALOGUE` (Manager role guard, AA05) |
| `/api/users…`, `/api/invitations…` | `MANAGE_ACCOUNTS` (Administrator role guard, AA05) |

### 3.3 Ownership and Guessed Identifiers

Ownership is checked in the application layer, which has the data:

- An **account order** is read by its owner while the owner holds `VIEW_OWN_ORDER` (the Customer role), and by holders of `VIEW_ORDERS_AND_QUEUE`.
- A **guest order** is read only with its order-specific access token (`X-Order-Access-Token`); only the token's SHA-256 hash is stored (ADR-0028).
- Anyone else receives `404`, not `403`, so order identifiers cannot be probed. Order numbers, order identifiers and delivery markers are never credentials.

### 3.4 Role Changes and Inactive Accounts

The session identifies the account, but its state is read again on every request (AA03/AA04). Removing a role, or deactivating the account, therefore applies to the very next request of an existing session: a removed role gives `403`, an inactive account gives `401`. The SPA re-checks the session on every navigation of a protected area.

### 3.5 Service Identities

Each inter-service direction has its own secret, with no user roles:

| Direction | Credential | Grants |
|---|---|---|
| Planning service → back end | `BACKEND_SERVICE_TOKEN` | Read the planning datasets, planning input snapshots, preparation queue feed and preparation definitions (`/api/planning/…`). A user session is never accepted there. |
| Back end → planning service | `PLANNING_SERVICE_TOKEN` (new) | Call `POST /bom`, `POST /planning` and `POST /schedule`. `GET /health` stays public for health checks. |

Until Sprint 3 the planning service relied only on the internal network. It now refuses calculation and scheduling requests without the back end's token (`401 UNAUTHORIZED`), and refuses every such request when no token is configured (`503 SERVICE_TOKEN_NOT_CONFIGURED`). The back end reports either case to clients as the planning service being unavailable (`503 PLANNING_SERVICE_UNAUTHORIZED`) and logs the cause. Separate tokens give each direction the least privilege and allow independent rotation (see [ADR-0033](../../../architecture/adr/0033-operational-permissions-and-service-identities.md)).

### 3.6 Security Events

Every denial by a permission guard is recorded as a security event (AA05) with the roles that were required and the permission (`requiredPermission`). This is the base of the operational audit evidence of AA09.

## 4. Design

### 4.1 Decisions

- One permission catalogue in the domain, next to the roles (`domain/user/Permission.js`), used by the route guards and by the application services that check ownership. Permissions are not stored in the database: the matrix changes with the code and is reviewed with it.
- Routes declare a permission (`routeGuards.requirePermission(PERMISSIONS.X)`), never a list of roles; the guard derives the roles from the matrix.
- The SPA uses a copy of the matrix for navigation and actions only; the back end always enforces it.
- Service identities as described in 3.5 ([ADR-0033](../../../architecture/adr/0033-operational-permissions-and-service-identities.md)).

### 4.2 Main Implementation Components

| Service | Layer | Component | Responsibility |
|---|---|---|---|
| Back end | Domain | `Permission.js` | Permission catalogue and matrix; `rolesWith`, `hasPermission` |
| Back end | Presentation | `AuthorizationMiddleware.requirePermission`, `RouteGuards.requirePermission` | Permission guard; records the required permission when it denies |
| Back end | Presentation | Order, preparation queue, kitchen resource, timing rule, kitchen configuration and schedule routes | Declare the permission of each operational endpoint |
| Back end | Application | `GetOrderService`, `ResolveOrderClientService` | Order ownership and who may submit, from the matrix |
| Back end | Infrastructure | `HttpPlanningService` | Sends `PLANNING_SERVICE_TOKEN` to the planning service |
| Planning service | HTTP | `service_auth.pl` | Requires the back end's token on `/bom`, `/planning` and `/schedule` |
| SPA | Core | `permission-matrix.json`, `permissions.ts` (`can`, `PermissionService`) | Matrix copy and checks for the current user |
| SPA | Core | `permission.guard.ts` | Opens a route only to the holders of a permission |
| SPA | Core | `management-pages.ts` | Management pages declare their permission; their roles must match the matrix |
| SPA | Layout | Customer layout and home page | Ordering links shown only to guests and customers |

### 4.3 SPA

- The ordering pages (`/create`, `/cart`) are open to guests and customers (`permissionGuard('SUBMIT_OWN_ORDER')`); their links are hidden from Staff, Managers and Administrators, who would be refused by the API.
- The management pages of the catalogue, the kitchen viewer and configurations, the accounts and the privacy requests declare their permission in the page registry, so the sidebar and the management guard follow the matrix; the dashboard reads only the figures the role may read.
- `PermissionService.can(permission)` lets the WEB08 and WEB09 pages hide or disable each action for the current role, and `permissionGuard(permission)` protects their routes.
- The Privacy Policy page stays public.

### 4.4 Deployment

The planning service and the back end need the new `PLANNING_SERVICE_TOKEN`, different from `BACKEND_SERVICE_TOKEN` (`openssl rand -hex 32`). `infra/docker-compose.yml` requires it, like `BACKEND_SERVICE_TOKEN`: the server's `infra/.env` must define it before this version is deployed.

## 5. Testing

| Test | Proves |
|---|---|
| `backend/test/architecture/PermissionMatrix.test.js` | The matrix in the back end, the SPA copy and this document are identical (AC1) |
| `backend/test/Security/OperationalPermissions.api.test.js` | Each operational endpoint × each role and guests, through direct API calls (AC1, AC2); only guests and customers submit orders; the public catalogue stays public; Administrators have no restaurant-management access (AC3); ownership with guessed order identifiers, another guest's token, the marker and the order number as "credentials" (AC2, AC4); a removed role and a deactivated account are refused on the next request of an existing session (AC4); planning data only with the service token (AC4); denials recorded with the required permission |
| `backend/test/User/Permission.test.js` | Matrix helpers |
| `backend/test/Planning/infrastructure/HttpPlanningServiceSchedule.test.js` | The back end sends its service identity; a rejected identity is reported as unavailable (AC4) |
| `planning-service/test/service_auth_http_test.pl` | The planning service refuses missing, wrong and unconfigured credentials, does not accept the data token in the opposite direction, and keeps `/health` public (AC4) |
| `frontend/src/app/core/auth/permissions.spec.ts`, `permission.guard.spec.ts`, `management-pages.spec.ts`, customer layout spec | `can`, the permission guard, management pages consistent with the matrix and ordering links by role (AC1, AC2) |
| `frontend/e2e/aa08-operational-permissions.spec.ts` | Guest, Customer, Staff, Manager and Administrator navigate only where they should (AC1, AC2) |

Running the tests:

```bash
cd backend && npm test
cd planning-service && for t in test/*_test.pl; do swipl -q -s "$t" -g run_tests -t halt; done
cd frontend && npm test -- --watch=false
cd frontend && npm run test:e2e   # real back end and SPA, disposable MongoDB
```
