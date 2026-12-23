# ADR-0001: Modular Monolith with Clean Architecture and Domain-Driven Design

**Status:** Accepted  
**Decision Scope:** Backend Architecture  

## 1. Context and Problem

LaPrizza requires an integrated information system supporting multiple interconnected restaurant operations, including customer management, product and allergen management, pizza configuration, order processing, stock control, and kitchen planning.

These operations involve business rules that interact with one another. For example, a product may be sold directly, used as a pizza component, or subject to stock control. Pizza configuration also involves size-dependent pricing and allergen information.

As the system evolves, these rules must remain consistent without becoming tightly coupled to HTTP controllers, database models, or external services.

The team therefore needs a backend architecture that supports separation of concerns, modular development, maintainability, and testability while avoiding unnecessary deployment complexity.

## 2. Decision Drivers

- Preserve business rules independently of technical frameworks.
- Support complex and interconnected domain concepts.
- Organize functionality into cohesive modules.
- Enable unit and integration testing.
- Reduce coupling between application logic and persistence.
- Support future integration with external services.
- Keep deployment and operational complexity manageable for the project.

## 3. Considered Alternatives

### Alternative A — Traditional Layered Architecture

A conventional structure based on controllers, services, and repositories.

**Advantages:**
- Familiar and relatively simple.
- Low initial development overhead.
- Suitable for straightforward CRUD operations.

**Disadvantages:**
- Business logic may become scattered across services and persistence models.
- Application services may become tightly coupled to database implementations.
- Domain rules may be harder to isolate and test.

### Alternative B — Microservices Architecture

Split the backend into independently deployed services organized around business capabilities.

**Advantages:**
- Independent deployment and potential scaling.
- Strong deployment boundaries.
- Independent technology choices for different services.

**Disadvantages:**
- Requires service communication and distributed failure handling.
- Introduces additional deployment, monitoring, and configuration complexity.
- Cross-service consistency becomes more difficult.
- Increases integration and testing overhead.

### Alternative C — Modular Monolith with Clean Architecture and DDD

Develop a single deployable backend with internal functional modules and explicit architectural boundaries.

**Advantages:**
- Separates domain logic from infrastructure.
- Supports cohesive functional modules.
- Enables dependency inversion and isolated testing.
- Avoids distributed-system overhead for core backend functionality.

**Disadvantages:**
- Requires more initial structure than a simple layered application.
- Architectural boundaries must be enforced by the team.
- Backend modules share a deployment unit.

## 4. Decision

The team adopts a **Modular Monolith based on Clean Architecture principles and Domain-Driven Design (DDD)** for the LaPrizza Backend API.

The backend is organized into four principal layers:

- **Presentation:** HTTP controllers, request validation, authentication, authorization, and error handling.
- **Application:** use-case orchestration, application services, and interfaces for required dependencies.
- **Domain:** entities, value objects, and business invariants.
- **Infrastructure:** database repositories and adapters for external technologies.

Functional capabilities are organized into cohesive modules.

Dependencies are structured so that business logic does not depend directly on Express, Mongoose, or external service implementations.

The main Backend API remains one deployable application. The independent SWI-Prolog planning service will be addressed separately another ADR.

## 5. Rationale

The principal reason for this decision is that **LaPrizza contains business rules that extend beyond simple data management**.

The same product may participate in several restaurant operations, while pizza configuration involves relationships between components, sizes, prices, and allergens. These rules must remain consistent regardless of whether an operation is triggered by an HTTP request, an administrative workflow, or a future integration.

A traditional layered architecture would be simpler initially, but it would provide weaker protection against business rules becoming coupled to persistence models and application services accumulating multiple responsibilities.

Clean Architecture is preferred because it establishes explicit dependency boundaries. This allows the team to implement and test domain rules independently of Express and MongoDB, reducing the impact of changes to technical components.

DDD complements this approach by encouraging the team to model restaurant concepts explicitly through entities, value objects, and invariants, rather than treating the domain merely as database records.

The team also considers a microservices architecture unnecessarily complex for the core backend at the current project scale. Although the system covers several functional areas, these areas share related business information and require coordinated operations. Splitting them into independently deployed services would introduce network communication, distributed consistency concerns, and additional operational overhead without a demonstrated need for independent scaling.

A modular monolith therefore offers a suitable compromise: **internal separation and maintainability without distributing the core backend across multiple services**.

The team accepts the additional effort required to define interfaces and enforce architectural boundaries because these costs support the project's maintainability and testing objectives.

## 6. Consequences

### Positive

- Business rules can be tested independently of HTTP and persistence.
- Domain concepts and invariants are explicitly represented.
- Database and external-service implementations can be isolated behind interfaces.
- Functional modules can evolve with reduced coupling.
- The core backend has a simpler deployment model than a microservices architecture.

### Negative and Risks

- Additional abstractions increase initial implementation effort.
- Poor dependency management can compromise the architecture.
- Functional modules may become coupled if boundaries are not maintained.
- Changes to the backend require deployment of the monolith as a whole.
- The team must consistently apply architectural conventions.

## 7. Architectural Impact

This decision is represented in:

- **High-Level Module Decomposition:** Presentation, Application, Domain, and Infrastructure modules.
- **High-Level Module Uses:** dependencies and dependency inversion through contracts.
- **Backend Component Diagram:** controllers, application services, domain model, repository interfaces, and infrastructure adapters.
- **C4 Container Diagram:** Backend API represented as a single deployable container.

The AI Planning Service is modeled as a separate integration, not as another module deployed inside the backend monolith.

## 8. Validation

The architecture should be verified by checking that:

- Domain classes do not import Express or Mongoose.
- Controllers delegate business operations to Application services.
- Application services use repository contracts.
- Infrastructure implements the required contracts.
- Domain invariants can be tested without database or HTTP dependencies.
- Functional modules have identifiable responsibilities.