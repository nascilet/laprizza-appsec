# ADR-0002: Node.js and Express for the Backend API

**Status:** Accepted  
**Decision Scope:** Backend Technology  

## 1. Context and Problem

The LaPrizza Backend API must expose operations to the Web Application, coordinate restaurant workflows, access persistent data, and communicate with external services.

The system includes operations such as managing products, customers, allergens, and pizza sizes, with further functionality involving orders, stock, and planning.

The backend technology must support HTTP communication, asynchronous database access, modular development, and automated testing.

It must also allow the team to implement the Clean Architecture boundaries established in ADR-0001 without forcing the Domain layer to depend on a web framework.

## 2. Decision Drivers

- Support HTTP/JSON APIs.
- Integrate with MongoDB and external HTTP services.
- Handle concurrent I/O operations efficiently.
- Support modular organization and automated testing.
- Allow explicit control over architectural boundaries.
- Minimize unnecessary framework complexity.
- Provide a mature ecosystem of libraries and development tools.

## 3. Considered Alternatives

### Alternative A — Java with Spring Boot

**Advantages:**
- Mature enterprise ecosystem.
- Built-in dependency injection.
- Extensive infrastructure and testing support.
- Strong framework conventions.

**Disadvantages:**
- Introduces a different runtime and language ecosystem.
- Framework configuration and conventions increase initial setup complexity.
- Some built-in capabilities may be unnecessary for the current backend scope.

### Alternative B — Node.js with NestJS

**Advantages:**
- Structured module organization.
- Built-in dependency injection.
- Established conventions for controllers and services.
- Integration with the Node.js ecosystem.

**Disadvantages:**
- Introduces framework-specific abstractions and conventions.
- Encourages use of its dependency-injection container.
- Provides additional structure that may duplicate architectural conventions already defined by the team.

### Alternative C — Node.js with Express

**Advantages:**
- Lightweight and flexible HTTP framework.
- Straightforward routing and middleware.
- Compatible with explicit dependency composition.
- Mature Node.js ecosystem.
- Does not impose a specific application architecture.

**Disadvantages:**
- Architectural boundaries are not enforced by the framework.
- Validation, error handling, and dependency injection require explicit design.
- Team conventions are necessary to prevent inconsistent implementations.

## 4. Decision

The team adopts **Node.js as the backend runtime and Express as the HTTP framework**.

Express is used in the Presentation layer to expose HTTP endpoints, configure routes, and execute middleware.

Application services and Domain objects remain independent of Express-specific APIs.

Database access and external HTTP communication are handled through Infrastructure implementations.

Dependency composition is managed explicitly and will be documented in another ADR.

## 5. Rationale

The selection of Node.js and Express was strongly influenced by the technological stack adopted and demonstrated in the ARQSI course.

The course materials provide examples of REST API development using Node.js and Express, including routing, middleware, asynchronous operations, and integration with MongoDB through Mongoose.

Aligning the backend with these technologies allows the team to build upon the concepts, examples, and development practices covered during the course. This reduces the learning and integration risks associated with introducing a different backend ecosystem within the project's academic constraints.

From a technical perspective, Node.js is suitable for the application's predominantly I/O-oriented operations, including HTTP request handling, database access, and communication with external services.

Express provides the HTTP functionality required by the backend while remaining sufficiently lightweight to support the Clean Architecture organization adopted by the team.

Alternatives such as NestJS and Spring Boot could also satisfy the application's functional and architectural requirements. NestJS would offer more built-in structure and dependency injection, while Spring Boot would provide a mature enterprise application framework.

However, neither alternative offers a sufficiently compelling advantage for the current project to outweigh the additional learning and integration effort associated with departing from the course's reference stack.

Therefore, the decision is based on a combination of **alignment with ARQSI, reduced development risk, and technical suitability**, rather than a claim that Node.js and Express are inherently superior to the alternatives.

The team accepts the additional responsibility of defining and maintaining its own architectural conventions, dependency composition, validation, and error-handling mechanisms.

## 6. Consequences

### Positive

- Lightweight HTTP layer compatible with Clean Architecture.
- Straightforward integration with MongoDB and external HTTP services.
- Explicit control over dependency composition.
- Asynchronous I/O support for API operations.
- Reduced dependence on framework-specific architectural mechanisms.

### Negative and Risks

- Express does not automatically enforce architectural boundaries.
- The team must implement consistent validation and error-handling mechanisms.
- Middleware ordering requires attention.
- CPU-intensive synchronous operations may block the Node.js event loop.
- Flexibility may lead to inconsistent implementations without shared conventions.

## 7. Architectural Impact

This decision is reflected in:

- **C4 Container Diagram:** Backend API identified as Node.js/Express.
- **Backend Component Diagram:** REST Controllers, request validation, authentication, and centralized error handling.
- **High-Level Module Decomposition:** Express belongs to Presentation.
- **High-Level Module Uses:** Application and Domain remain independent of Express.

The planned SWI-Prolog service executes reasoning independently and is accessed through an Infrastructure adapter.

## 8. Validation

The implementation should demonstrate that:

- Express routes delegate operations to controllers and Application services.
- Domain entities do not depend on Express.
- Application services can be tested without starting an HTTP server.
- Middleware handles relevant HTTP concerns consistently.
- Asynchronous failures are propagated to centralized error handling.
- Planning operations do not execute CPU-intensive Prolog reasoning inside the Node.js event loop.