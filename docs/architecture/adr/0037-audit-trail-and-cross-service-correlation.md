# ADR-0037: Audit Trail and Cross-Service Correlation

**Status:** Proposed
**Decision Scope:** Backend API, AI Planning Service: Security Events, Change Records, Correlation Identifiers and Audit Access

## 1. Context and Problem

AA09 asks for attributable access and change records:

- "Record successful/failed authentication, denied access and changes to plans, roles, execution, resource availability and Privacy Policy versions, plus data-subject request actions using actor, timestamp/timezone, target, outcome and correlation identifier where available."
- "Correlate one workflow across services. Restrict audit access, define retention and avoid logging credentials or unnecessary personal data."

AA05 already stores **refused** requests (`authentication_required`, `access_denied`, `csrf_rejected`) in the `securityevents` collection, with a 90-day TTL. That collection has three limits:

- It records no successful or failed logins and no changes.
- It has no target, outcome or correlation identifier.
- It cannot be read through the API.

A plan request also crosses three services: SPA → Backend API → AI Planning Service → Backend API (snapshot read). Nothing links those requests today.

Some areas the criterion names have no back end yet:

- Execution belongs to BCK16/BCK17, which are still open.
- Privacy Policy versions and data-subject requests: only the permissions exist (AA08).

## 2. Decision Drivers

- One place to investigate: refusals, logins and changes must be read together, by actor, target, time or correlation identifier.
- No endpoint may be forgotten: recording must be declared next to the route guard, not repeated in every controller.
- Recording must never block or change the response (AA05).
- No credentials, cookies, tokens, request bodies, query strings or emails in the records.
- The same correlation identifier must follow one workflow through the SPA, the back end and the AI service.

## 3. Considered Alternatives

### Alternative A: extend the AA05 security events into one audit trail

- Keep `securityevents` and add the fields AA09 needs:
  - `outcome` (`SUCCESS`, `FAILURE`, `DENIED`);
  - `action`;
  - `targetType` and `targetId`;
  - `correlationId`;
  - `actorKind` (`USER`, `SERVICE`, `ANONYMOUS`);
  - `code` (the error code of a failure);
  - `details` (a small, whitelisted object).
- New event types:
  - `authentication`: login and Google sign-in;
  - `change`: a state-changing operation;
  - `service_access`: the AI service reading planning inputs.
- **Route-level declaration:** `auditChange({ action, targetType, targetId, details })` sits right after the route guard. It records the outcome when the response finishes, from the status code and only the response's `code`. Refusals before the guard are already recorded by AA05, so nothing is recorded twice.
- **Correlation:**
  - A middleware accepts a valid `X-Correlation-Id` header, or creates a UUID. It returns the id in the response and keeps it in an `AsyncLocalStorage` request context.
  - `HttpPlanningService` sends it to the AI service.
  - The AI service forwards it when it reads the snapshot back, so all three requests share one identifier.
- **Audit access:** `GET /api/security-events` with a new permission, `VIEW_SECURITY_EVENTS` (Administrator only), added to the AA08 matrix.

### Alternative B: a separate audit collection for changes

There would be two stores and two retention rules, and an investigation would have to join them by time. AA05 refusals and AA09 changes describe the same requests, so they belong together.

### Alternative C: record changes inside each application service

The actor, the request and the correlation identifier would have to be passed into every service, and every new service would need its own call. The route declaration keeps that information in the presentation layer, where it already is.

### Alternative D: an external log stack (ELK, Loki)

It would need new infrastructure, owned by ASIST, for one collection that MongoDB already holds with a TTL. Exporting can be added later without changing the records.

## 4. Decision

**Alternative A.**

- **Time:** every record has `createdAt` (a UTC instant, returned with `Z`) and `timeZone: "UTC"`.
- **Outcome by status:** `< 400` is `SUCCESS`, `401`/`403` is `DENIED`, and any other status is `FAILURE`.
- **Failed logins:** they never store the email or the password. The actor is `ANONYMOUS`, and the record keeps only the error code (for example, `INVALID_CREDENTIALS` or `ACCOUNT_LOCKED`).
- **Retention:** 90 days (TTL index), as in AA05. This is enough to investigate an incident, and it limits the time IP addresses and user ids are kept.
- **Not built here:** the BCK16/BCK17 execution routes and the future Privacy Policy and data-subject routes must declare `auditChange`. The action names are reserved in the catalogue: `EXECUTION_*`, `PRIVACY_POLICY_*` and `DATA_SUBJECT_REQUEST_*`.

## 5. Consequences

### Positive

- One query by `correlationId` shows a plan request in the SPA, the call to the AI service, and the AI service's read of the snapshot.
- A change endpoint that does not declare `auditChange` is easy to find in a review: the declaration sits next to the guard.
- Existing AA05 records and tests stay valid; the new fields are optional for them.

### Negative

- The AI service had to forward one header: a small change in the planning service's back-end client.
- Records are best effort: if MongoDB is down, the response goes on and the failure is only written to the console (AA05).
- The audit trail has an API but no SPA page.

## 6. Related

- [ADR-0033](0033-operational-permissions-and-service-identities.md): permissions and service identities.
- [ADR-0034](0034-preparation-plan-lifecycle.md) and [ADR-0035](0035-preparation-plan-amendments.md): plan changes.
- AA05 README: security events.
