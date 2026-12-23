# ADR-0005: JWT Authentication and Role-Based Access Control

**Status:** Accepted  
**Decision Scope:** Authentication and Authorization  

## 1. Context and Problem

LaPrizza requires user authentication and authorization to protect restaurant management operations.

Sprint 1 User Story BCK01 establishes that the system must support user registration and management, authentication using credentials, identification of authenticated users, and roles that distinguish permitted operations.

Different users must not automatically have access to the same functionality. For example, operations intended for restaurant management must be restricted to appropriately authorized users.

The team must choose how the Backend API authenticates requests and determines whether an authenticated user may execute a protected operation.

## 2. Decision Drivers

- Satisfy the authentication and role-management requirements of BCK01.
- Protect operations exposed by the REST API.
- Establish user identity for subsequent requests.
- Support different permissions according to user roles.
- Keep authentication and authorization consistent across endpoints.
- Avoid unnecessary session-management infrastructure.
- Support automated testing of access-control behavior.

## 3. Considered Alternatives

### Alternative A — Server-Side Sessions

The backend creates and stores a session after successful authentication. The client sends a session identifier with subsequent requests.

**Advantages:**
- Sessions can be invalidated centrally.
- Authentication state remains under server control.
- Suitable for traditional web applications.

**Disadvantages:**
- Requires session storage and lifecycle management.
- Distributed deployments may require shared session storage.
- Introduces additional state-management infrastructure.

### Alternative B — JWT Authentication Without Role-Based Authorization

The backend issues a signed token identifying the authenticated user, but access decisions are handled individually without a consistent role model.

**Advantages:**
- Simple token-based authentication.
- No server-side session lookup is required for every request.

**Disadvantages:**
- Does not adequately address role-based access requirements.
- Authorization rules may become inconsistent across endpoints.
- Access-control logic may be duplicated.

### Alternative C — JWT Authentication with Role-Based Access Control

The backend issues signed JWT access tokens and applies authorization rules according to user roles.

**Advantages:**
- Supports stateless authentication of API requests.
- Provides a consistent mechanism for identifying authenticated users.
- RBAC maps naturally to the required distinction between user responsibilities.
- Authentication and authorization checks can be implemented through reusable middleware.

**Disadvantages:**
- Issued tokens remain valid until expiration unless additional revocation mechanisms exist.
- Token signing keys and expiration policies must be managed securely.
- Role changes may not take effect immediately if authorization relies on role claims embedded in existing tokens.
- RBAC may become insufficient for more granular authorization requirements.

## 4. Decision

The team adopts **JSON Web Tokens (JWT) for authentication and Role-Based Access Control (RBAC) for authorization**.

After successful authentication, the backend issues a signed access token identifying the authenticated user.

Protected endpoints require valid authentication credentials.

Authorization checks determine whether the authenticated user has a role permitted to execute the requested operation.

Authentication and authorization are enforced in the Backend API rather than relying on frontend route restrictions.

The implementation must use appropriate credential-storage practices, secure token-signing configuration, token expiration, and suitable responses for authentication and authorization failures.

## 5. Rationale

The primary reason for this decision is that **LaPrizza requires authenticated access to a REST API shared by different categories of users with different responsibilities**.

JWT provides a practical way for the SPA to authenticate subsequent HTTP requests without requiring the backend to maintain a conventional server-side session for every authenticated client.

Server-side sessions would also satisfy the authentication requirements and offer advantages for immediate session invalidation. However, they would introduce session storage and lifecycle management that the team considers unnecessary for the current API architecture.

JWT is therefore preferred for its compatibility with the selected REST API and its relatively simple request-authentication model, rather than because it is inherently more secure than server-side sessions.

JWT alone does not solve authorization.

BCK01 explicitly requires roles that distinguish permitted operations. RBAC provides a consistent mechanism for associating protected operations with these roles instead of implementing unrelated authorization checks in each controller.

The team recognizes that RBAC is most appropriate when permissions can be expressed through defined user responsibilities. More granular authorization, such as checking ownership of a particular resource, may still require additional application-level rules.

The team accepts the trade-offs of token-based authentication, particularly token expiration, revocation, and the handling of role changes.

For this reason, JWT validation and authorization must be implemented consistently, and the backend must remain the authoritative enforcement point for protected operations.

## 6. Consequences

### Positive

- Consistent authentication across protected REST endpoints.
- Clear distinction between authentication and authorization.
- Reusable authorization checks based on user roles.
- No conventional server-side session storage is required for basic request authentication.
- Authentication behavior can be tested independently of the frontend.

### Negative and Risks

- Token theft may permit unauthorized access until token expiration or revocation.
- Token-signing secrets and expiration policies require secure management.
- Revoking tokens before expiration requires an additional strategy.
- Role changes may require fresh authorization information.
- RBAC may need complementary resource-level authorization rules.
- Incorrect middleware configuration could expose protected endpoints.

## 7. Architectural Impact

This decision is represented in the **Backend Component Diagram** through the Authentication & Authorization component.

Authentication and authorization operate at the Presentation boundary, while business-specific permission rules may require Application or Domain checks.

The SPA is responsible for sending authentication credentials with protected requests, but it is not responsible for enforcing backend permissions.

The REST API returns appropriate authentication and authorization errors without exposing sensitive information.

## 8. Validation

The implementation should demonstrate that:

- Valid credentials allow authentication.
- Invalid credentials do not grant access.
- Protected endpoints reject missing, invalid, or expired tokens.
- Users cannot execute operations outside their permitted roles.
- Authorization is enforced by the backend.
- Credentials are stored securely.
- Authentication and authorization failures return appropriate HTTP responses.
- Automated tests cover representative authorized and unauthorized scenarios.
