# ADR-0033: Operational Permission Matrix and Service Identities

**Status:** Accepted

**Decision Scope:** Security, Authorization, and Inter-Service Communication

## 1. Context and Problem

Sprint 3 adds client ordering, the preparation queue, kitchen resources, preparation planning, execution and the kitchen viewer. AA08 requires "explicit permissions for the new operational capabilities", documented and enforced "in both SPA and APIs", with the Sprint 2 roles "extended explicitly, never implicitly". It also states that "Administrator account management alone grants no restaurant-management rights" and requires "authenticated service identities for inter-service access".

Until Sprint 3, authorization was a list of roles written in each route (ADR-0016, AA05), and the SPA kept its own table of management pages by role (WEB03). The new capabilities would add more such lists in three places (routes, application services and SPA), with nothing keeping them consistent. Ownership of guest and account orders is already decided in ADR-0028.

Between services, the planning service reads data from the back end with `BACKEND_SERVICE_TOKEN` (ADR-0013), but the back end called the planning service without any credential, relying only on the internal network.

## 2. Decision Drivers

- One explicit statement of who may do what, reviewable and testable.
- The same rules in the APIs, the application services and the SPA.
- Denials that can be audited (AA09).
- Authenticated identities in both directions between the back end and the planning service.
- No new infrastructure or database collections.

## 3. Considered Alternatives

### Alternative A — Permission Catalogue in Code, Copied to the SPA

Define each operational capability as a permission and map permissions to roles in one domain module. Routes declare the permission; the guard derives the roles. The SPA uses a JSON copy of the matrix, and a test compares the code, the copy and the documented table.

**Advantages:**
- One matrix, versioned and reviewed with the code that uses it.
- Routes state intent (`MANAGE_PREPARATION_PLANS`) instead of repeating role lists.
- Drift between the back end, the SPA and the documentation fails the build.

**Disadvantages:**
- Changing a permission requires a release.

### Alternative B — Permissions Stored in the Database

Store roles and permissions as data, editable by an Administrator.

**Advantages:**
- Changes without a release.

**Disadvantages:**
- The requirements fix the matrix; no story asks for configurable permissions.
- An Administrator could grant restaurant-management rights to themselves, which AA08 forbids.
- Adds a collection, an API, a UI and migration for no requirement.

### Alternative C — Keep Role Lists in Each Route

**Advantages:**
- No change.

**Disadvantages:**
- The matrix exists only implicitly, spread over routes, services and the SPA, so it cannot be documented or checked as a whole.

## 4. Decision

The team adopts **Alternative A**.

### Permission Matrix

`backend/src/domain/user/Permission.js` defines the permissions and their holders: the four stored roles and `Guest`, the anonymous client, which is not a stored role. The matrix is documented in the [AA08 documentation](../../user-stories/AA/AA08/README.md#31-permission-matrix) and copied to `frontend/src/app/core/auth/permission-matrix.json`; a back-end test fails if the three differ.

### Enforcement

- Operational routes use `routeGuards.requirePermission(permission)`, which allows the roles that hold the permission and records denials as security events with the required permission.
- Application services that need data to decide (order ownership, who may submit) use `hasPermission(roles, permission)` from the same module. Reading an order without access answers `404` (ADR-0028).
- The account's roles and state are read on every request, so a removed role or a deactivated account applies to the next request of an existing session.
- The SPA uses the matrix to guard routes (`permissionGuard`) and to show, hide or disable navigation and actions (`PermissionService.can`). It never replaces the back-end check.

### Service Identities

Each direction between the back end and the planning service has its own bearer token, compared without revealing timing differences:

| Direction | Token | Accepted on |
|---|---|---|
| Planning service → back end | `BACKEND_SERVICE_TOKEN` | `/api/planning/…` (read-only planning data); never a user session |
| Back end → planning service | `PLANNING_SERVICE_TOKEN` | `POST /bom`, `POST /planning`, `POST /schedule`; `GET /health` stays public |

The planning service refuses calculation requests without a configured token (`503`) and with a missing or wrong one (`401`). Service identities have no user roles.

## 5. Rationale

A catalogue in code is the simplest way to make the matrix explicit, enforce it in one place per layer and prove it consistent. Storing permissions would add configurability that no requirement asks for, and would let account management grant restaurant rights, which AA08 explicitly forbids.

Separate tokens per direction follow least privilege: a leaked data-reading token does not allow starting calculations, and each token can be rotated without the other.

## 6. Consequences

### Positive

- The matrix is documented, enforced and tested from one definition.
- New stories (BCK14–BCK18, WEB08–WEB10, GDP04–GDP05) protect their routes by naming a permission.
- Denials record the required permission, which supports the AA09 evidence.
- The planning service no longer trusts the network alone.

### Negative and Risks

- Changing the matrix requires a release.
- Deployments must define `PLANNING_SERVICE_TOKEN`; Compose refuses to start without it.

## 7. Architectural Impact

- Back end: `domain/user/Permission.js`, the permission guard and the Sprint 3 operational routes; `HttpPlanningService` sends `PLANNING_SERVICE_TOKEN`.
- Planning service: `http/service_auth.pl` wraps the calculation and scheduling handlers.
- SPA: permission matrix copy, `can`, `PermissionService`, `permissionGuard`, and the management page registry linked to permissions.
- Infrastructure: `PLANNING_SERVICE_TOKEN` in `infra/docker-compose.yml` and the environment templates.

## 8. Validation

The implementation must demonstrate that:

- The matrix in the back end, the SPA copy and the documentation are identical.
- Every operational endpoint refuses guests (`401`) and roles without the permission (`403`), including direct API calls.
- An Administrator alone has no restaurant-management access.
- Guessed order identifiers, another guest's token, order numbers and delivery markers give no access to an order.
- A removed role and a deactivated account are refused on the next request.
- The planning service refuses calculations without the back end's token, and the back end's data endpoints refuse user sessions.
