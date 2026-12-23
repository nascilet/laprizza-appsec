# ADR-0016: Secure Session Management

**Status:** Accepted
**Decision Scope:** Authentication Session Management

## 1. Context and Problem

LaPrizza must maintain authenticated sessions securely across SPA navigation and protect access to restricted functionality.

Both local and external authentication must use consistent session protection mechanisms. The existing architecture adopts JWT-based API authentication and backend-enforced role-based access control.

However, JWT signature and expiration validation alone do not guarantee that a terminated session cannot be reused before its token expires.

The team must define how authentication tokens are stored, validated, expired, and revoked to meet secure session handling requirements.

## 2. Decision Drivers

- Support local and external authentication consistently.
- Protect authentication tokens from unnecessary exposure.
- Maintain authentication across SPA navigation and page refreshes.
- Prevent reuse of terminated sessions.
- Handle expired and invalid sessions securely.
- Preserve backend-enforced authentication and RBAC.
- Avoid exposing session information in URLs or diagnostic messages.
- Minimize unnecessary architectural complexity.

## 3. Considered Alternatives

### Alternative A — JWT in Browser Storage

Store JWTs in localStorage or sessionStorage and send them through the Authorization header.

**Advantages:**
- Straightforward integration with REST APIs.
- Does not require cookie-based authentication.
- Supports stateless JWT validation.

**Disadvantages:**
- Tokens are accessible to JavaScript and may be exposed through XSS.
- Requires additional mechanisms for immediate token revocation.
- Places token management responsibilities in the frontend.

### Alternative B — JWT in Secure HTTP-Only Cookies with Revocation

Store short-lived JWTs in secure cookies and maintain backend-side revocation information.

**Advantages:**
- Prevents frontend JavaScript from directly reading authentication tokens.
- Maintains authentication across navigation and page refreshes.
- Preserves JWT-based API authentication.
- Supports immediate invalidation of terminated sessions.

**Disadvantages:**
- Requires CSRF protection.
- Requires careful cookie and cross-origin configuration.
- Revocation introduces backend-side state and validation overhead.

### Alternative C — Server-Side Sessions with Opaque Cookies

Store session state on the backend and identify sessions through opaque cookies.

**Advantages:**
- Provides centralized control over session validity.
- Supports immediate session invalidation.
- Avoids exposing authentication tokens to frontend JavaScript.

**Disadvantages:**
- Requires persistent server-side session storage.
- Introduces a different authentication model from the existing JWT approach.
- Requires more substantial changes to the current authentication architecture.

## 4. Decision

The team adopts **short-lived application JWTs stored in Secure, HttpOnly cookies, with backend-enforced token revocation**.

The session management strategy establishes that:

- The backend issues an application JWT after successful local or external authentication.
- The JWT is delivered through a cookie configured with `Secure`, `HttpOnly`, and an appropriate `SameSite` policy.
- Frontend JavaScript does not directly access authentication tokens.
- The backend validates token signature, expiration, and revocation status on protected requests.
- Each JWT contains a unique identifier (`jti`) to support revocation.
- State-changing requests using cookie authentication are protected against CSRF.
- Logout revokes the active JWT on the backend and clears the authentication cookie.
- Revoked token identifiers remain recorded until their original expiration.
- Expired or invalid sessions require reauthentication.

Automatic token renewal is not introduced initially, avoiding additional complexity unless future requirements justify it.

The frontend must clear sensitive application state after logout and must not expose protected information through previously visited pages.

## 5. Rationale

Secure HTTP-only cookies prevent frontend JavaScript from directly accessing authentication tokens, reducing their exposure in the event of XSS.

Short-lived JWTs limit the duration for which a compromised token may remain valid. However, token expiration alone cannot guarantee immediate logout invalidation.

Backend-enforced revocation addresses this limitation by ensuring that terminated tokens are rejected even before their expiration.

This approach preserves the existing JWT-based authentication and RBAC model while introducing the limited server-side state necessary for secure session invalidation.

Compared with browser storage, it reduces direct token exposure. Compared with replacing JWT authentication with conventional server-side sessions, it retains the established authentication mechanism.

The team therefore prioritizes **secure token handling, effective logout, and compatibility with the existing architecture**.

## 6. Consequences

### Positive

- Authentication tokens are not directly accessible to frontend JavaScript.
- Sessions persist across SPA navigation and page refreshes.
- Local and external authentication share the same session protection mechanisms.
- Logout prevents reuse of the terminated JWT.
- Backend authentication and authorization remain authoritative.
- Existing JWT-based authentication is preserved.

### Negative and Risks

- Cookie-based authentication requires CSRF protection.
- Cookie configuration must account for HTTPS and deployment origins.
- Revocation requires backend-side storage and an additional validation check.
- Revocation information must remain available until token expiration.
- Multiple backend instances must share revocation information.
- Expired sessions require users to authenticate again.

## 7. Architectural Impact

The **Backend Component View** should represent JWT issuance, validation, and revocation responsibilities.

The **Frontend Component View** should represent authentication state, logout, and session-expiration handling without exposing authentication tokens to frontend application code.

The deployment configuration must support HTTPS, secure cookies, and any required cross-origin communication settings.

The backend must provide a revocation mechanism, with revoked `jti` values retained until their corresponding tokens expire.

This decision **extends ADR-0005** by defining secure token delivery, session expiration, and backend-enforced revocation. It preserves JWT-based authentication and RBAC while introducing the limited server-side state required for session invalidation.

## 8. Validation

The implementation should demonstrate that:

- Successful local and external authentication establishes a protected application session.
- Authentication cookies use `Secure` and `HttpOnly` attributes.
- Frontend JavaScript cannot directly read authentication tokens.
- Protected requests require a valid, non-revoked JWT.
- State-changing requests are protected against CSRF.
- Logout clears the authentication cookie and revokes the active JWT.
- Reusing a revoked JWT does not grant access to protected operations.
- Expired or invalid sessions require reauthentication.
- Session information is not exposed in URLs, user-facing messages, or diagnostic logs.
- Previously visited protected pages do not reveal sensitive information after logout.
- Backend authorization remains enforced independently of frontend navigation controls.
