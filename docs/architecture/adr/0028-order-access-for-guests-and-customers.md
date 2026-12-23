# ADR-0028: Order Access for Guests and Customers

**Status:** Accepted

**Decision Scope:** Security, Authorization, and API Contracts

## 1. Context and Problem

From Sprint 3, clients may order pizzas without an account. AA08 states that "authenticated Customers and unauthenticated Guests may create, quote and submit their own pizza orders through the SPA", that guest acknowledgements and later guest order access must be bound "to the originating session or a protected order-specific token", and that "a delivery-marker code is not an access credential". Guests must not access internal queues, planning, execution, or the viewer.

The existing security model (ADR-0016) uses a session JWT stored in an HttpOnly cookie and a CSRF token bound to that session. The CSRF protection only applies to requests that carry a session cookie, and every protected route requires an authenticated session.

The team must define how guests submit and later read their orders, how account orders are bound to their owner, and who can submit orders, without weakening the existing session and CSRF protection.

## 2. Decision Drivers

- Allow guests to order and later read their own order without an account.
- Preserve the session and CSRF model defined in ADR-0016.
- Ensure that order identifiers and delivery markers cannot be used to access orders.
- Avoid storing guest personal data only to identify a guest.
- Keep order confirmation as the client's own action, never a staff approval.
- Protect the public ordering endpoints against abuse, in particular submission, which reserves a finite set of delivery markers.

## 3. Considered Alternatives

### Alternative A — Order-Specific Access Token in a Request Header

Generate a random token for each guest order, return it once, store only its hash, and require it in a request header to read the order.

**Advantages:**
- Not sent automatically by the browser, so it is not exposed to CSRF.
- Requires no server-side session for guests.
- Grants access to a single order only.

**Disadvantages:**
- A guest who loses the token can no longer read the order.

### Alternative B — Anonymous Guest Session Cookie

Create an anonymous session cookie for guests and bind their orders to it.

**Advantages:**
- Familiar mechanism for the SPA.

**Disadvantages:**
- Cookies are sent automatically, so the CSRF protection would have to be extended to anonymous sessions.
- Requires expiry and clean-up of anonymous sessions.

### Alternative C — Order Number and Delivery Marker

Allow guests to read an order by providing its order number and delivery marker.

**Advantages:**
- No additional secret.

**Disadvantages:**
- Both values are guessable or visible to other people.
- The requirements explicitly forbid using the marker as a credential.

## 4. Decision

The team adopts an **order-specific access token sent in a request header** for guests, together with optional authentication on the public order endpoints.

### Optional Authentication

Public order endpoints accept requests with or without a session. Without a session cookie, the request is treated as a guest. With an invalid or expired session, the request is rejected with `401` instead of being silently treated as a guest. With a valid session, the account and its roles apply, and state-changing requests still require the CSRF token.

### Who Can Submit

Orders can be submitted by guests and by accounts with the Customer role. Staff and Managers cannot submit orders in their own name, because the confirmation of an order is the client's submission.

### Account Orders

Account orders store the customer number and user identifier of their owner. Only that account, Managers, and Staff can read them.

### Guest Orders

When a guest order is accepted, the back end generates a random 256-bit token and returns it once in the submission response. Only its SHA-256 hash is stored. The SPA keeps the token for the session and sends it in the `X-Order-Access-Token` header to read the order, and the back end compares it in constant time. A repeated submission does not return the token again, because it is not stored.

### Access Errors

Reading an order without access returns `404`, not `403`, so that order identifiers cannot be probed.

### Internal and Service Access

Managers and Staff can list orders and read the preparation queue. The AI planning service reads the preparation queue with its service token (`BACKEND_SERVICE_TOKEN`), and that feed contains no client data.

### Abuse Protection

Order submission and quoting are limited per client IP address, with separate budgets so that a client revising a draft does not exhaust its submissions, and orders are limited to a maximum number of pizzas. Because the back end runs behind the frontend reverse proxy, it must be configured with the number of trusted proxies (`TRUST_PROXY`), so that rate limiting and security events use the client's address rather than the proxy's.

## 5. Rationale

A token in a request header gives guests access to their order without introducing a new automatically sent credential, so the CSRF protection of ADR-0016 remains sufficient.

Storing only a hash means that a database leak does not reveal usable tokens, and the token grants access to one order only.

Rejecting invalid sessions instead of downgrading them to guests prevents a signed-in user from unknowingly creating a guest order after their session expires.

Restricting submission to guests and customers keeps the confirmation as the client's own action, as required by the Sprint 3 scope rules.

Answering `404` to unauthorized readers avoids revealing which order identifiers exist.

## 6. Consequences

### Positive

- The session and CSRF model of ADR-0016 remains unchanged.
- Guest orders store no personal data.
- A leaked database does not expose usable guest tokens.
- Delivery markers are never used as credentials.

### Negative and Risks

- A guest who loses the token cannot read the order again, although the order remains confirmed and is prepared.
- Rate limiting kept in memory applies per back-end instance.
- An incorrect `TRUST_PROXY` value would make all clients share the proxy's address, or allow clients to spoof their address.

## 7. Architectural Impact

The authentication middleware gains an optional authentication mode for public endpoints that also serve signed-in users.

The order API contract includes the `X-Order-Access-Token` header and returns the guest access token only in the response that creates the order.

The back-end configuration gains the `TRUST_PROXY` variable, set to one proxy in the Docker Compose deployment, where the back end is reachable only through the frontend nginx.

The permission matrix of AA08 must include the order and preparation queue endpoints defined here.

## 8. Validation

The implementation must demonstrate that:

- A guest can submit an order, receives the access token once, and can read the order only with it.
- A customer's order is bound to the account and cannot be read by another customer.
- Reading an order without access, or with a guessed identifier, returns `404`.
- Staff and Managers cannot submit orders in their own name.
- A signed-in submission without the CSRF token is rejected.
- An invalid session is rejected instead of being treated as a guest.
- Only Managers and Staff can read the internal order list and the preparation queue.
- The planning service feed contains no client data.
- Excessive quotes and submissions from one client are rejected with `429`.
