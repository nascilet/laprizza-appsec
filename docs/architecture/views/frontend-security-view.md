# Frontend Security — Component View

## 1. Purpose

The Frontend Security Component View describes authentication interfaces, authentication state, route protection, and CSRF handling within the LaPrizza Angular Single-Page Application.

It also explains how the frontend initiates **backend-mediated Google OpenID Connect (OIDC)** authentication without handling external provider credentials or tokens.

## 2. Primary Presentation

![LaPrizza Frontend Security Component Diagram](../diagrams/svg/frontend_security_component.svg)

**PlantUML source:** [frontend_security_component.puml](../diagrams/puml/frontend_security_component.puml)

The Backend API is an external container relative to the Angular SPA.

The Google Identity Provider is not shown as a direct frontend dependency because the OIDC protocol is coordinated by the backend.

## 3. Element Catalog

### 3.1 Components and Responsibilities

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Authentication UI** | Angular | Presents local login, registration (local and Google), and access-denied pages. |
| **Password Recovery & Activation UI** | Angular | Presents password recovery, password reset, and account activation pages. |
| **PasswordRecoveryService** | Angular Service | Requests recovery links and resets passwords. |
| **AuthService** | Angular Service | Manages authentication state and application session interactions; starts Google sign-in by navigating to the backend endpoint. |
| **Authentication & Access Guards** | Angular Guards | Protect account, management, and kitchen routes according to the user roles. |
| **CSRF Interceptor** | Angular HttpInterceptor | Adds the session CSRF token to state-changing requests. |
| **Operational Permissions** | Angular service, guard and JSON matrix | AA08: `permission-matrix.json` (copy of the back-end matrix), `can`/`PermissionService` to show, hide or disable actions, and `permissionGuard(permission)` for routes such as ordering (guests and customers only). The back end enforces the same matrix ([ADR-0033](../adr/0033-operational-permissions-and-service-identities.md)). |

### 3.2 External Elements

| External Element | Technology | Responsibility |
|---|---|---|
| **Backend API** | Node.js / Express | Handles local authentication, Google OIDC initiation and callback, application sessions, authorization and CSRF enforcement. |

Google is an external identity provider used by the **backend**, not a component of the Angular SPA.

### 3.3 Relationships and Dependencies

| Source | Destination | Relationship |
|---|---|---|
| Authentication UI | AuthService | Requests local authentication or initiates Google sign-in. |
| Authentication & Access Guards | AuthService | Checks authentication state and access information. |
| AuthService | Backend API | Sends local authentication requests and starts Google sign-in at `/api/auth/google`. |
| CSRF Interceptor | Backend API | Processes applicable outgoing HTTP requests for CSRF protection. |
| Password Recovery & Activation UI | PasswordRecoveryService | Requests recovery and reset. |
| PasswordRecoveryService | Backend API | Requests password recovery through REST / JSON. |

The external login begins with a browser navigation rather than an Angular-side OIDC token exchange.

The backend subsequently coordinates redirection and callback handling with Google.

### 3.4 Provided and Required Interfaces

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Authentication UI** | Login, registration and external sign-in UI | AuthService |
| **Password Recovery & Activation UI** | Recovery, reset, and activation UI | PasswordRecoveryService |
| **PasswordRecoveryService** | Password recovery operations | Backend API password recovery endpoints |
| **AuthService** | Authentication operations, session state and Google sign-in initiation | Backend API authentication endpoints |
| **Authentication & Access Guards** | Route access decisions | AuthService |
| **CSRF Interceptor** | CSRF request processing | Applicable HTTP requests and CSRF configuration |

## 4. Architectural Decisions and Constraints

### 4.1 Backend-Mediated External Authentication

LaPrizza uses backend-mediated OIDC with OAuth 2.0 Authorization Code Flow and PKCE, as defined by ADR-0015.

The frontend presents the external login action and initiates navigation to `/api/auth/google`.

The backend handles OIDC protocol details, provider callback processing, identity verification, and internal account resolution.

The frontend does not implement a separate OIDC client or process Google-issued tokens.

### 4.2 Authentication and Session State

AuthService coordinates local login and session-aware frontend behavior.

Both local and external authentication converge on the backend-managed application session.

According to ADR-0016, the backend issues short-lived application JWTs in Secure, HttpOnly cookies; frontend JavaScript does not read the JWT.

### 4.3 Route Protection

Angular guards consult AuthService to decide whether navigation to protected frontend routes is appropriate.

These checks improve navigation and usability but do not constitute authoritative authorization.

The backend enforces permissions on protected API operations.

### 4.4 CSRF Protection

The CSRF Interceptor applies the frontend side of CSRF protection to applicable HTTP requests.

Backend CSRF validation remains authoritative.

This concern is distinct from route guarding and external identity verification.

### 4.5 External Login Flow

1. The user selects Google sign-in in the Authentication UI.
2. AuthService navigates the browser to `/api/auth/google`.
3. The Backend API initiates the OIDC flow and redirects the browser to Google.
4. Google returns the browser to the backend callback endpoint.
5. The backend validates the external identity, resolves the internal account and establishes the LaPrizza session.
6. The user returns to the SPA with an application authentication context.

### 4.6 Separation of Concerns

The frontend owns presentation, navigation and authentication-state consumption.

The backend owns provider-specific OIDC operations, account linking, session issuance and authorization.

This avoids coupling Angular feature components to Google-specific protocol details.

## 5. Related Documentation

- [Container View](03-container.md)
- [Backend Authentication & Customer Management Component View](backend-authentication-customer-management-view.md)
- [Frontend User Administration Component View](frontend-user-administration-view.md)
- [ADR-0015: External Identity Provider Integration](../adr/0015-external-identity-provider-integration.md)
- [ADR-0016: Secure Session Management](../adr/0016-secure-session-management.md)
- [ADR-0005: JWT Authentication and RBAC](../adr/0005-jwt-authentication-rbac.md)