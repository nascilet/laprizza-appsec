# Backend Authentication & Customer Management — Component View

## 1. Purpose

This view describes the Backend API components responsible for local and external authentication, account activation, password recovery, authorization, session management, user administration, and customer profiles.

It highlights **backend-mediated Google OIDC**, internal account resolution and the separation between identity verification and application authorization.

## 2. Primary Presentation

![LaPrizza Backend Authentication & Customer Management Component Diagram](../diagrams/svg/backend_authentication_customer_management_component.svg)

**PlantUML source:** [backend_authentication_customer_management_component.puml](../diagrams/puml/backend_authentication_customer_management_component.puml)

The diagram identifies logical responsibilities within the Node.js / Express Backend API.

Google, the email server, and MongoDB are external to the backend container boundary.

## 3. Element Catalog

### 3.1 Components and Responsibilities

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Authentication Controllers** | Express | Local login and logout, CSRF token, password recovery, Google sign-in, account linking, and external account activation. |
| **User, Customer & Invitation Controllers** | Express | User administration, customer profiles, and activation invitations. |
| **Session & Access Middleware** | Express Middleware | HttpOnly JWT session, CSRF protection, authentication, role authorization, and recording of refused attempts (AA04, AA05). |
| **Authentication Services** | Application Services | Local login, password recovery, external identity login, registration and linking, account activation, session revocation, and security events. |
| **User, Customer & Invitation Services** | Application Services | Accounts, roles, customer profiles, and invitations. |
| **User & Customer Domain Model** | JavaScript / DDD | User, customer, invitation, password reset token, and password and login throttling policies. |
| **Security Adapters** | bcrypt / openid-client | Password hashing and the Google OpenID Connect provider, behind Application ports. |
| **Email Adapters** | Nodemailer | Invitation and password recovery emails. |
| **User & Customer Repositories** | MongoDB Adapters | Users, customers, external identities, invitations, reset tokens, login attempts, revoked sessions, and security events. |

These are architectural components rather than claims that every row corresponds to one source file or class.

### 3.2 External Elements

| External Element | Technology | Interaction |
|---|---|---|
| **Web Application** | Angular SPA | Authenticates and requests user and customer operations. |
| **Google Identity Provider** | OpenID Connect | Authenticates external users in the backend-mediated authorization code flow. |
| **Email Server** | SMTP | Delivers invitation and password recovery emails. |
| **Database** | MongoDB | Persists account, customer, and security data. |

### 3.3 Relationships and Dependencies

| Source | Destination | Relationship |
|---|---|---|
| Web Application | Authentication Controllers | Authenticates through REST / JSON. |
| Web Application | User, Customer & Invitation Controllers | Manages accounts and profiles through REST / JSON. |
| Authentication Controllers | Session & Access Middleware | Issue and revoke sessions. |
| User, Customer & Invitation Controllers | Session & Access Middleware | Are protected by authentication and role authorization. |
| Authentication Controllers | Authentication Services | Invoke the authentication use cases. |
| User, Customer & Invitation Controllers | User, Customer & Invitation Services | Invoke the account use cases. |
| Session & Access Middleware | Authentication Services | Resolves the session user and revoked sessions, and records refused attempts. |
| Authentication Services | User, Customer & Invitation Services | Create accounts and invitations (registration, external registration). |
| Authentication Services; User, Customer & Invitation Services | User & Customer Domain Model | Apply domain rules. |
| Authentication Services | Security Adapters | Hash passwords and verify Google identities. |
| Authentication Services; User, Customer & Invitation Services | Email Adapters | Send recovery links and invitations. |
| Authentication Services; User, Customer & Invitation Services | User & Customer Repositories | Read and update persistent data. |
| Security Adapters | Google Identity Provider | Authorization code flow with PKCE. |
| Email Adapters | Email Server | Send emails through SMTP. |
| User & Customer Repositories | Database | Read and write persistent data. |

### 3.4 Provided and Required Interfaces

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Authentication Controllers** | Authentication HTTP endpoints | Authentication Services; Session & Access Middleware |
| **User, Customer & Invitation Controllers** | User, customer, and invitation HTTP endpoints | User, Customer & Invitation Services; Session & Access Middleware |
| **Session & Access Middleware** | Session handling and request protection | Authentication Services |
| **Authentication Services** | Authentication, recovery, activation, and session revocation use cases | Domain model; password hasher, identity provider, email, and repository ports |
| **User, Customer & Invitation Services** | Account, role, profile, and invitation use cases | Domain model; email and repository ports |
| **User & Customer Domain Model** | Business rules and invariants | None |
| **Security Adapters** | Password hasher and external identity provider ports | bcrypt; Google OpenID Connect endpoints |
| **Email Adapters** | Email ports | SMTP server |
| **User & Customer Repositories** | Repository ports | MongoDB |

## 4. Architectural Decisions and Constraints

### 4.1 Backend-Mediated Google OIDC

ADR-0015 selects backend-mediated OpenID Connect using OAuth 2.0 Authorization Code Flow with PKCE.

The SPA starts the flow through the Backend API.

The backend communicates with Google through the Google OpenID Connect adapter, which implements an Application-owned identity provider port, validates the response, and returns the verified identity to the authentication use cases.

Provider-specific credentials and tokens are not handled by Angular application code.

### 4.2 Internal Identity and Account Association

External authentication verifies an identity but does not assign LaPrizza permissions.

The backend resolves the corresponding internal account and its roles.

As defined by ADR-0015, identity association uses the provider `issuer` and `sub` claims; an email address alone is not sufficient proof of account ownership.

### 4.3 Session Establishment and Revocation

Local and external authentication converge on the same application session model, managed by the Session & Access Middleware in the Presentation layer, because the session is an HTTP concern.

ADR-0016 defines short-lived JWTs delivered in Secure, HttpOnly cookies, backend token revocation, and CSRF protection for state-changing requests.

The backend remains responsible for validating session signatures, expiration and revocation status.

### 4.4 Authorization and RBAC

The Session & Access Middleware enforces permissions on protected backend operations; roles and the account status are read from the back end on each request, never from the session token.

Frontend route guards are not a substitute for backend authorization.

Internal roles are managed by LaPrizza independently of Google's identity claims.

### 4.5 Separation Between Presentation, Application and Domain Responsibilities

Express controllers expose HTTP interfaces; application services coordinate use cases; domain objects enforce business rules; repository adapters provide persistence.

Technical capabilities (password hashing, the OpenID Connect provider, email, persistence, and transactions) are Application ports implemented by Infrastructure adapters, so the use cases do not depend on bcrypt, openid-client, Nodemailer, or Mongoose (ADR-0001, ADR-0023).

### 4.6 User and Customer Management

User, Customer & Invitation Services coordinate account administration, role assignments, customer profile data, and activation invitations. Handling personal data requests is planned.

Persistent changes are made through repository adapters; controllers remain responsible for HTTP-level interactions.

### 4.7 Error and Security Boundaries

The backend handles failed or cancelled OIDC authentication, invalid callbacks, unauthorized account association and invalid sessions.

Provider responses must be validated before internal authentication is established.

Error responses follow the application's centralized backend error-handling approach.

### 4.8 Architectural Scope

The diagram shows logical components and essential dependencies, not an exhaustive source-code class map.

The Google OpenID Connect flow is entirely backend-mediated; there is no frontend OIDC client.

## 5. Related Documentation

- [Container View](03-container.md)
- [Frontend Security Component View](frontend-security-view.md)
- [Frontend User Administration Component View](frontend-user-administration-view.md)
- [Customer Profile Domain Model](../../domain/core-domain-model.md#31-customer-address-and-marketing-consent)
- [Account Activation Class Diagram](../../user-stories/AA/AA06/svg/account-activation-class-diagram.svg)
- [ADR-0001: Layered Monolithic Backend](../adr/0001-layered-monolithic-backend.md)
- [ADR-0005: JWT Authentication and RBAC](../adr/0005-jwt-authentication-rbac.md)
- [ADR-0006: Centralized Error Handling](../adr/0006-centralized-error-handling.md)
- [ADR-0015: External Identity Provider Integration](../adr/0015-external-identity-provider-integration.md)
- [ADR-0016: Secure Session Management](../adr/0016-secure-session-management.md)
- [ADR-0023: Convention-Based Dependency Injection Container](../adr/0023-convention-based-dependency-injection-container.md)
