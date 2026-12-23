# ADR-0015: External Identity Provider Integration

**Status:** Accepted 
**Decision Scope:** External Authentication Integration

## 1. Context and Problem

LaPrizza must support authentication through an external Identity Provider (IdP), alongside existing local authentication.

External authentication must verify the user's identity without requiring LaPrizza to collect or store their external credentials.

The application must also integrate externally authenticated users with its existing internal account, role, and authorization mechanisms.

The team must define how the SPA, Backend API, and external Identity Provider cooperate during authentication.

## 2. Decision Drivers

- Support OpenID Connect (OIDC) with OAuth 2.0.
- Preserve local authentication.
- Avoid handling external provider passwords.
- Verify external identities securely.
- Integrate with existing backend authentication and RBAC.
- Keep provider-specific authentication logic outside UI components.
- Handle authentication failures and cancellations securely.
- Minimize exposure of external authentication tokens.
- Prevent unauthorized account association.

## 3. Considered Alternatives

### Alternative A — Direct SPA Authentication

The SPA communicates with the Identity Provider using OIDC Authorization Code Flow with PKCE and manages the resulting tokens.

**Advantages:**
- Standard approach for browser-based applications.
- Does not require the backend to coordinate the OIDC redirect flow.

**Disadvantages:**
- External tokens are handled in the browser.
- Requires additional client-side token lifecycle management.
- Increases the complexity of integrating external identities with internal authentication.

### Alternative B — Backend-Mediated OIDC Authentication

The backend coordinates the OIDC authentication flow, validates the provider's response, and establishes authentication using LaPrizza's existing mechanisms.

**Advantages:**
- Centralizes external identity verification.
- Keeps provider tokens outside frontend application code.
- Integrates with existing internal accounts and RBAC.
- Allows local and external authentication to converge on the same backend authentication model.

**Disadvantages:**
- Requires backend endpoints for authentication initiation and callback handling.
- Introduces additional backend responsibilities.
- Requires secure management of OIDC configuration and temporary authentication state.

### Alternative C — Provider-Issued Tokens Used Directly by the API

The SPA authenticates with the Identity Provider and sends provider-issued access tokens directly to protected LaPrizza endpoints.

**Advantages:**
- Reduces the need for application-issued authentication tokens.
- Uses the provider's token infrastructure.

**Disadvantages:**
- Couples API authentication to the external provider.
- Complicates coexistence with local authentication.
- Requires careful mapping between external identities and internal roles.

## 4. Decision

The team adopts **backend-mediated OpenID Connect authentication using OAuth 2.0 Authorization Code Flow with PKCE**.

The authentication process will follow these steps:

1. The user selects external authentication in the SPA.
2. The application initiates the authentication flow through the backend.
3. The user is redirected to the external Identity Provider.
4. After authentication, the provider redirects the user to the backend callback endpoint.
5. The backend validates the authentication response and establishes the verified external identity.
6. The backend resolves the corresponding internal user account.
7. The backend establishes application authentication using LaPrizza's existing JWT-based mechanism.
8. The user returns to the SPA with an authenticated application context.

The backend must validate the OIDC response, including `state`, `nonce`, token signature, issuer, audience, and expiration, as applicable.

External identities must be associated with internal accounts using the provider's `issuer` and `sub` claims. Email addresses alone must not be used as proof of account ownership.

External provider tokens must not be exposed to frontend application code.

Internal roles and permissions remain managed and enforced by LaPrizza.

Session lifecycle, application token delivery, renewal, and logout behavior will be defined separately.

## 5. Rationale

Backend-mediated OIDC authentication provides a clear boundary between external identity verification and LaPrizza's internal authentication and authorization.

It allows the backend to validate the provider's response and securely associate the verified identity with an internal account before protected functionality becomes available.

Authorization Code Flow with PKCE protects the authorization code exchange against interception and misuse. OIDC response validation also protects against forged or mismatched authentication responses.

Using the combination of `issuer` and `sub` provides a stable identifier for external identities and avoids relying solely on potentially shared or changeable email addresses.

This approach also avoids requiring Angular components to manage external provider tokens.

Using the existing JWT-based authentication mechanism preserves a consistent API authentication model for both local and external users.

Direct SPA authentication is viable but introduces additional browser-side token management. Accepting provider tokens directly would create stronger coupling between the Backend API and the external Identity Provider.

The selected approach prioritizes **centralized identity verification, secure account association, and compatibility with existing authentication mechanisms**.

## 6. Consequences

### Positive

- External authentication integrates with the existing backend security model.
- External provider credentials are never collected by LaPrizza.
- External tokens remain outside frontend application code.
- Local and external users share the same internal authorization model.
- Provider-specific integration is isolated from UI components.
- External identity association uses verified provider identifiers.

### Negative and Risks

- Additional backend endpoints and OIDC configuration are required.
- Authentication redirects and callbacks require secure validation.
- External provider availability affects external login.
- Account linking and provisioning require explicit security rules.
- Temporary authentication state must be protected against replay and cross-site request forgery.
- Provider keys and configuration changes require appropriate handling.

## 7. Architectural Impact

The **Container View** should represent the external Identity Provider and its interaction with the Backend API.

The **Backend Component View** should include an external authentication component responsible for OIDC coordination, response validation, and internal identity resolution.

The **Frontend Component View** should represent the external login entry point and authentication result handling.

## 8. Validation

The implementation should demonstrate that:

- Users can choose between local and external authentication.
- External authentication redirects to the Identity Provider and returns to LaPrizza.
- The backend validates the OIDC response, including applicable security claims and parameters.
- Authorization Code Flow uses PKCE.
- External passwords are never collected or stored by LaPrizza.
- Failed, cancelled, or invalid authentication does not grant access.
- External identities are associated with internal accounts using verified `issuer` and `sub` values.
- Internal roles determine access to protected functionality.
- External provider tokens are not exposed to frontend application code.
- Both authentication methods use the same backend authorization rules.