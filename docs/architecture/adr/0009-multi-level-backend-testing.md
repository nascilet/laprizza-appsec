# ADR-0009: Multi-Level Backend Testing

**Status:** Accepted  
**Decision Scope:** Testing Strategy and Quality Assurance  

## 1. Context and Problem

The LaPrizza backend implements business rules, application workflows, REST endpoints, authentication mechanisms, and persistent data operations.

These responsibilities introduce different types of defects.

For example:

- A domain entity may accept an invalid business state.
- An application service may coordinate a workflow incorrectly.
- A repository may persist or retrieve information incorrectly.
- An API endpoint may return an inappropriate status code.
- A protected endpoint may allow unauthorized access.

Sprint 1 User Story ARC05 requires automated tests covering relevant business rules and application behavior, including representative valid and invalid scenarios.

The team must choose a testing strategy that verifies these different responsibilities without relying exclusively on slow or infrastructure-dependent tests.

## 2. Decision Drivers

- Satisfy the automated testing requirements of ARC05.
- Verify domain invariants and validation rules.
- Detect regressions as the backend evolves.
- Test application behavior independently of infrastructure where possible.
- Verify persistence and HTTP integration.
- Cover both successful and unsuccessful scenarios.
- Keep the test suite repeatable for all team members.
- Support incremental development and integration.

## 3. Considered Alternatives

### Alternative A — Manual Testing Only

Verify functionality by manually invoking API endpoints and inspecting results.

**Advantages:**
- Useful for exploratory testing and demonstrations.
- Requires limited initial test infrastructure.

**Disadvantages:**
- Difficult to repeat consistently.
- Does not provide reliable regression protection.
- Time-consuming as functionality grows.
- Does not satisfy the project's automated testing requirements.

### Alternative B — API-Level Automated Tests Only

Test the backend primarily through HTTP requests against running application components.

**Advantages:**
- Verifies externally observable behavior.
- Covers routing, middleware, and response handling.
- Can validate complete application workflows.

**Disadvantages:**
- Tests may require more infrastructure and setup.
- Failures can be harder to isolate.
- Domain edge cases may require complicated scenarios.
- Test execution can be slower than isolated unit tests.

### Alternative C — Multi-Level Automated Testing

Combine focused unit tests with integration and API-level tests.

**Advantages:**
- Verifies behavior at different architectural boundaries.
- Supports fast feedback for domain rules.
- Tests infrastructure integration separately.
- Detects both local defects and interaction problems.
- Aligns with the responsibilities defined by Clean Architecture.

**Disadvantages:**
- Requires maintaining several categories of tests.
- Integration tests need controlled infrastructure or test environments.
- Some behavior may be exercised at multiple levels.
- Test setup and fixtures require ongoing maintenance.

## 4. Decision

The team adopts a **multi-level automated testing strategy** for the LaPrizza backend.

The strategy includes:

### Unit Tests

Focused tests for Domain and Application behavior, including:

- Entity and value-object invariants.
- Business rules.
- Validation logic.
- Application-service behavior using fake or mock dependencies.

### Integration Tests

Tests for interactions between application components and technical infrastructure, including:

- Repository implementations.
- MongoDB persistence behavior.
- Data mapping and relevant constraints.

### API Tests

Tests that exercise HTTP endpoints and verify:

- Request validation.
- Response structures and status codes.
- Authentication and authorization.
- Successful and unsuccessful operations.
- Error-handling behavior.

The test suite must be repeatable, maintained under version control, and executable in an appropriately configured development environment.

## 5. Rationale

The primary reason for adopting multi-level testing is that **LaPrizza's architecture separates responsibilities that require different verification approaches**.

Domain rules are central to the correctness of the system. For example, pizza configuration constraints, valid prices, allergen-related information, and product relationships must remain consistent as functionality evolves.

Testing these rules only through HTTP endpoints would make the tests unnecessarily dependent on routing, persistence, and application setup.

Unit tests provide faster and more focused feedback. They allow the team to verify business invariants directly and identify failures close to their source.

However, unit tests alone cannot establish that the complete system behaves correctly. A repository may contain mapping errors even when domain logic is correct, or an endpoint may apply middleware incorrectly despite a correct application service.

Integration tests are therefore needed to verify persistence and interactions between components.

API tests complement these levels by checking the externally observable behavior of the backend, including HTTP contracts, authentication, authorization, validation, and error handling.

Manual testing remains useful for exploratory verification and demonstrations, but it cannot replace automated regression tests. It is also insufficient on its own to satisfy ARC05.

The team therefore chooses a combination of test levels because **no single level provides sufficient confidence in both business correctness and integration behavior**.

This strategy is particularly appropriate for the selected Clean Architecture, where Domain and Application components can be tested independently of technical infrastructure.

The team accepts the additional effort required to maintain multiple test categories in exchange for improved defect detection, regression protection, and confidence during future development.

## 6. Consequences

### Positive

- Business invariants are verified independently of HTTP and persistence.
- Application services can be tested using injected substitutes.
- Persistence integration problems can be detected.
- API behavior is verified through externally observable contracts.
- Automated regression tests support incremental development.
- Failures can be diagnosed more precisely.
- Testing evidence supports Sprint 1 assessment.

### Negative and Risks

- Test development and maintenance require additional time.
- Integration tests may depend on database setup and cleanup.
- Poorly designed tests can become fragile or overly coupled to implementation details.
- Test data and fixtures require maintenance.
- Duplicate coverage may increase execution time without providing additional confidence.
- Automated tests do not eliminate the need for exploratory testing.

## 7. Architectural Impact

The testing strategy follows the boundaries established by Clean Architecture.

- **Domain:** isolated tests of business invariants and domain behavior.
- **Application:** tests of use cases using injected fake or mock dependencies.
- **Infrastructure:** integration tests of persistence adapters and data mapping.
- **Presentation:** API tests covering controllers, middleware, validation, authentication, and error responses.

Manual dependency injection supports isolated Application testing.

Repository contracts allow application behavior to be verified without requiring a real database for every test.

The testing strategy does not introduce a new production container or architectural layer.

## 8. Validation

The testing strategy should be evaluated by verifying that:

- Relevant business rules have automated tests.
- Tests include valid and invalid scenarios.
- Important domain invariants are verified.
- Application services can be tested without real infrastructure.
- Repository integration tests cover persistence behavior.
- API tests verify relevant HTTP contracts.
- Authentication and authorization scenarios are tested.
- The test suite is repeatable and maintained under version control.
- Testing results can be demonstrated as evidence for Sprint 1.
