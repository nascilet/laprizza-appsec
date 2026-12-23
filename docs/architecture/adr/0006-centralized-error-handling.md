# ADR-0006: Centralized Error Handling

**Status:** Accepted  
**Decision Scope:** Backend Error Management  

## 1. Context and Problem

The LaPrizza Backend API must handle errors arising from request validation, authentication, authorization, business-rule violations, persistence operations, and unexpected technical failures.

Without a consistent strategy, controllers may return different response structures for similar failures or expose technical details that should remain internal.

Sprint 1 architectural requirements establish that API operations must return appropriate HTTP status codes and that error responses must provide sufficient information for clients without exposing inappropriate implementation details.

The team must decide how errors are represented, propagated, and translated into HTTP responses.

## 2. Decision Drivers

- Provide consistent error responses across API endpoints.
- Distinguish expected application failures from unexpected technical failures.
- Avoid duplicated error-handling logic.
- Prevent internal implementation details from being exposed to clients.
- Support meaningful HTTP status codes.
- Simplify maintenance and testing.
- Keep HTTP-specific error representation outside the Domain layer.

## 3. Considered Alternatives

### Alternative A — Error Handling Inside Each Controller

Each controller catches exceptions and constructs its own HTTP response.

**Advantages:**
- Simple for a small number of endpoints.
- Error behavior is visible directly in the controller.

**Disadvantages:**
- Duplicates error-handling code.
- Can produce inconsistent response formats.
- Requires repeated changes when error conventions evolve.
- Increases the responsibilities of controllers.

### Alternative B — Generic Error Handling Without Explicit Error Categories

A global handler catches failures and returns a generic response.

**Advantages:**
- Centralized implementation.
- Simple initial configuration.
- Avoids exposing raw exceptions.

**Disadvantages:**
- Does not clearly distinguish validation, authorization, missing resources, and unexpected failures.
- May return inappropriate HTTP status codes.
- Provides insufficient information for clients to react correctly.

### Alternative C — Centralized Error Handling with Explicit Error Categories

Expected failures are represented through recognizable application or domain errors and translated into HTTP responses by a centralized handler.

**Advantages:**
- Consistent response structure.
- Separation between error detection and HTTP representation.
- Reduced duplication across controllers.
- Supports appropriate status-code mapping.
- Simplifies testing and maintenance.

**Disadvantages:**
- Requires defining and maintaining error categories.
- Incorrect classification can produce misleading responses.
- Errors must be propagated consistently.

## 4. Decision

The team adopts **centralized error handling for the Backend API**.

Controllers and application services identify or propagate failures according to their responsibilities.

Expected failures, such as invalid input, missing resources, authentication failures, authorization failures, and business-rule violations, are represented using appropriate error categories.

A centralized Express error-handling mechanism translates these failures into consistent HTTP responses.

Unexpected failures are handled without exposing stack traces, database details, or other sensitive implementation information to API clients.

The response format and mapping between error categories and HTTP status codes must be defined consistently across the API.

### 4.1 Error Categories

Domain and Application code throw typed errors and never set HTTP status codes. Infrastructure translates technology-specific failures into these categories (for example, repositories translate a MongoDB unique-index violation into `ConflictError`). The Presentation error middleware (`backend/src/presentation/middleware/error.middleware.js`) is the only place where errors are mapped to HTTP:

| Layer | Error | HTTP status |
|---|---|---|
| Domain | `DomainValidationError` | 400 |
| Application | `ValidationError` | 400 |
| Application | `AuthenticationError` | 401 |
| Application | `ForbiddenError` | 403 |
| Application | `NotFoundError` | 404 |
| Application | `ConflictError` | 409 |
| Application | `TooManyRequestsError` (sets `Retry-After`) | 429 |
| Application | `ServiceUnavailableError` | 503 |
| — | any other error | 500, with a generic message |

The response body is `{ "message": "..." }`, plus `details` for validation errors that carry them. An error may carry a `reason` with a machine-readable code when an endpoint contract requires one (for example, AI06 planning datasets and the Google flows).

## 5. Rationale

The main reason for centralizing error handling is that **LaPrizza exposes multiple REST endpoints across different functional modules, all of which must behave consistently when operations fail**.

The backend includes functionality for users, customers, products, allergens, pizza sizes, and other restaurant concepts. These modules may encounter similar categories of failure, such as invalid input, missing entities, or violations of business rules.

If each controller handled errors independently, the team would need to duplicate response-generation logic across these modules. This would increase maintenance effort and create a risk of inconsistent HTTP status codes or error structures.

A single generic error response would avoid some duplication but would not satisfy the need to distinguish meaningful failures. For example, a client should be able to distinguish an invalid request from a missing resource or an internal server error.

Centralized handling with explicit error categories offers a better balance between consistency and useful error information.

This approach also supports Clean Architecture. Domain and Application code can express failures without depending on Express response objects, while the Presentation layer determines how those failures are communicated over HTTP.

The team therefore prioritizes **consistent API behavior, reduced duplication, and separation of responsibilities**.

The trade-off is the need to maintain a clear error taxonomy and ensure that failures are propagated correctly through the application layers.

## 6. Consequences

### Positive

- Consistent HTTP error responses.
- Reduced duplication in controllers.
- Easier maintenance of error conventions.
- Better separation between business failures and HTTP representation.
- Reduced risk of exposing sensitive technical information.
- Centralized behavior can be tested systematically.

### Negative and Risks

- Error categories and mappings require maintenance.
- Incorrect error classification may produce inappropriate status codes.
- Unexpected exceptions must not be silently hidden from diagnostic logging.
- Asynchronous failures must reach the centralized handler.
- Overly generic responses may make client-side error handling difficult.

## 7. Architectural Impact

The **Backend Component Diagram** includes a Centralized Error Handler associated with the Presentation layer.

Controllers delegate operations to Application services and allow relevant failures to propagate to the error-handling mechanism.

Domain and Application code must not construct Express response objects.

The REST API exposes a consistent error contract to the SPA.

## 8. Validation

The implementation should demonstrate that:

- Similar failures produce consistent response structures.
- Invalid requests return appropriate client-error responses.
- Missing resources are distinguished from unexpected server failures.
- Authentication and authorization failures are handled appropriately.
- Business-rule violations are communicated without exposing internal implementation details.
- Unexpected failures do not expose stack traces or sensitive information.
- Automated API tests cover representative error scenarios.
- No layer other than Presentation expresses HTTP status codes (checked by `test/architecture/LayerDependencies.test.js`).
