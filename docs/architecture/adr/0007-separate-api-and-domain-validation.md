# ADR-0007: Separate API and Domain Validation

**Status:** Accepted  
**Decision Scope:** Validation and Business Invariants  

## 1. Context and Problem

LaPrizza must validate data received through its REST API while preserving the business rules defined by the domain model.

These are related but distinct responsibilities.

For example, an API request may contain a missing required field, an invalid data type, or a malformed identifier. These problems concern the structure and validity of the incoming request.

Other constraints concern the business domain itself, such as valid prices, pizza component quantities, relationships between pizza sizes and component configurations, or restrictions governing predefined pizza configurations.

Sprint 1 architectural requirements establish that input data must be validated before business operations are executed and that API operations must preserve domain invariants.

The team must decide whether to perform validation only at the API boundary or separate transport-level validation from domain-level validation.

## 2. Decision Drivers

- Reject malformed API requests early.
- Preserve domain invariants independently of HTTP.
- Avoid duplicating business rules across controllers.
- Keep transport concerns separate from domain concepts.
- Provide meaningful validation errors.
- Support isolated domain testing.
- Allow business logic to be reused by future application integrations.

## 3. Considered Alternatives

### Alternative A — Validation Only in Controllers

Controllers validate both request structure and business constraints.

**Advantages:**
- Straightforward for simple CRUD endpoints.
- Validation occurs before invoking application services.
- Fewer validation mechanisms initially.

**Disadvantages:**
- Business rules become coupled to HTTP.
- Domain objects may be created without enforcing their invariants.
- Rules may be duplicated across endpoints.
- Other entry points could bypass controller validation.

### Alternative B — Validation Only in the Domain

All validation is delegated to domain entities and value objects.

**Advantages:**
- Business invariants remain centralized.
- Domain objects protect their own validity.
- Rules are independent of the transport mechanism.

**Disadvantages:**
- The Domain layer may receive malformed transport data.
- HTTP-specific concerns may become mixed with business validation.
- Basic request errors become harder to distinguish from business-rule violations.

### Alternative C — Separate API and Domain Validation

Validate request structure at the API boundary and enforce business invariants in the Domain layer.

**Advantages:**
- Clear separation of responsibilities.
- Early rejection of malformed requests.
- Domain invariants remain independent of HTTP.
- Different validation failures can produce meaningful responses.
- Domain rules can be tested independently.

**Disadvantages:**
- Requires two validation mechanisms.
- Some constraints may appear similar at both boundaries.
- Responsibilities must be defined carefully to avoid unnecessary duplication.

## 4. Decision

The team adopts **separate API-level and Domain-level validation**.

### API-Level Validation

The Presentation layer validates incoming request data, including:

- Required fields.
- Expected data types.
- Request structure and format.
- Syntactic validity of identifiers and other inputs.

Invalid requests are rejected before the corresponding application operation proceeds.

### Domain-Level Validation

The Domain layer enforces business invariants, including:

- Valid domain values.
- Constraints on entities and value objects.
- Business relationships and cardinality rules.
- Rules governing valid state changes.

Application services coordinate operations and may perform additional use-case checks involving repositories or multiple domain objects.

Database constraints complement these mechanisms but do not replace domain validation.

## 5. Rationale

The reason for separating validation is that **LaPrizza must protect both its HTTP interface and the consistency of its business model**.

API validation and domain validation address different kinds of problems.

For example, checking whether a request contains a numeric price is a transport-boundary concern. Determining whether that price satisfies the business rules for a product is a domain concern.

Similarly, checking whether a pizza component identifier has the expected format is different from verifying that a component is valid for a particular pizza configuration.

If all validation were performed in controllers, business rules would depend on HTTP-specific code. This would undermine the Clean Architecture decision and create a risk that future integrations could bypass those rules.

If all validation were delegated to the Domain layer, malformed request structures would unnecessarily reach business objects, and the system would lose a clear distinction between transport errors and business-rule violations.

Separating the two levels therefore provides a better balance.

The Presentation layer protects the API contract, while the Domain layer protects business correctness regardless of how an operation is invoked.

This distinction is especially important because LaPrizza is expected to integrate with a SPA, 3D functionality, and AI planning capabilities. Business invariants must remain valid even when operations originate from different parts of the system.

The team accepts the additional validation structure because it improves correctness, reuse, and architectural consistency.

## 6. Consequences

### Positive

- Malformed requests are rejected early.
- Business invariants remain independent of HTTP.
- Validation responsibilities are easier to understand.
- Domain behavior can be tested without API infrastructure.
- Future integrations cannot bypass domain rules merely by avoiding HTTP controllers.
- Error responses can distinguish input problems from business-rule violations.

### Negative and Risks

- Validation logic must be maintained at different architectural boundaries.
- Poor responsibility allocation may duplicate constraints unnecessarily.
- Some business checks require application-level coordination.
- Database constraints must remain consistent with domain requirements.
- Changes to business rules may affect multiple validation-related tests.

## 7. Architectural Impact

The **Backend Component Diagram** identifies Request Validation in Presentation and the Domain Model as separate components.

The **High-Level Module Decomposition** places API validation in Presentation and business invariants in Domain.

Application services coordinate use cases and enforce relevant workflow preconditions.

Infrastructure maintains database constraints needed to preserve persistence integrity.

The Centralized Error Handler translates validation failures into appropriate HTTP responses.

## 8. Validation

The implementation should demonstrate that:

- Malformed requests are rejected before application operations execute.
- Domain objects reject invalid business states.
- Domain invariants remain enforced when objects are used without HTTP controllers.
- API validation does not replace domain validation.
- Persistence operations cannot bypass required business invariants.
- Automated tests cover valid and invalid input scenarios.
- Domain tests verify business constraints independently of HTTP.
