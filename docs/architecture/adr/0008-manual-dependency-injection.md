# ADR-0008: Manual Dependency Injection

**Status:** Superseded by ADR-0023  
**Decision Scope:** Dependency Management and Application Composition  

## 1. Context and Problem

The LaPrizza backend follows Clean Architecture, where Application services depend on abstractions rather than concrete infrastructure implementations.

For example, application services require repositories to access persistent information, while Infrastructure provides MongoDB/Mongoose implementations of those repository contracts.

The backend must create these objects and connect their dependencies without introducing direct dependencies from Application services to Infrastructure implementations.

The team must choose how dependencies are constructed and supplied to the components that require them.

## 2. Decision Drivers

- Respect Clean Architecture dependency boundaries.
- Keep Application services independent of concrete Infrastructure implementations.
- Support replacement of dependencies during testing.
- Avoid unnecessary framework-specific mechanisms.
- Make dependency composition understandable and explicit.
- Keep the approach manageable for the current project scope.

## 3. Considered Alternatives

### Alternative A — Direct Dependency Construction

Application services instantiate their required repositories and technical dependencies directly.

**Advantages:**
- Simple initial implementation.
- No separate dependency-composition mechanism.

**Disadvantages:**
- Application services become coupled to concrete implementations.
- Unit testing becomes harder.
- Replacing persistence implementations requires changes to application code.
- Violates the intended dependency inversion boundaries.

### Alternative B — Dependency Injection Framework or Container

Use a library or framework-managed container to register and resolve dependencies.

**Advantages:**
- Automates dependency construction.
- Can simplify management of large dependency graphs.
- Supports lifecycle and scope management.
- Reduces repetitive composition code.

**Disadvantages:**
- Introduces an additional dependency and configuration mechanism.
- May obscure how dependencies are constructed.
- Adds abstraction that may not be necessary for a relatively small backend.
- Incorrect configuration may produce runtime resolution failures.

### Alternative C — Manual Dependency Injection

Construct concrete implementations explicitly at the application composition boundary and pass them to the components that require them.

**Advantages:**
- Dependencies remain explicit.
- No additional DI framework is required.
- Supports dependency inversion and isolated testing.
- Composition is straightforward to inspect and debug.
- Fits the lightweight Express approach.

**Disadvantages:**
- Requires manual composition code.
- Can become verbose as the number of dependencies grows.
- Object lifecycle management remains the team's responsibility.
- Changes to constructors may require updates to composition code.

## 4. Decision

The team adopts **manual dependency injection** for the LaPrizza Backend API.

Application services receive required dependencies through explicit construction or equivalent injection mechanisms rather than creating concrete repositories internally.

Infrastructure implementations are instantiated at the application's composition boundary.

Controllers receive the application services they require.

The composition code is responsible for connecting concrete implementations to the corresponding abstractions.

No dependency-injection container is required for the current backend implementation.

## 5. Rationale

The primary reason for selecting manual dependency injection is that **LaPrizza requires dependency inversion but does not currently demonstrate a need for a dedicated dependency-injection framework**.

Clean Architecture requires Application services to remain independent of persistence implementations and external service adapters.

Directly constructing MongoDB repositories inside Application services would violate this principle and make isolated testing more difficult.

Both manual dependency injection and a DI container can solve this problem.

A DI container would become more attractive if the backend had a large dependency graph, complex object lifecycles, or extensive configuration requirements.

However, the current backend uses a manageable set of controllers, application services, repositories, and infrastructure components. Explicitly constructing and connecting these objects provides the required architectural separation without introducing another framework.

This approach is also consistent with the choice of Express. Since Express does not impose a dependency-injection mechanism, manual composition allows the team to retain control over how components are assembled.

Manual dependency injection also makes testing straightforward: a unit test can construct an application service with a fake or mock repository rather than requiring a real MongoDB connection.

The team therefore prioritizes **explicitness, simplicity, and testability over automated dependency resolution**.

The accepted trade-off is that dependency composition must be maintained manually and may need to be reconsidered if the application grows substantially.

## 6. Consequences

### Positive

- Application services remain independent of concrete repositories.
- Dependencies are visible and explicit.
- Unit tests can replace infrastructure dependencies easily.
- No additional DI framework is required.
- Composition can be debugged without framework-specific mechanisms.
- Supports the selected Clean Architecture boundaries.

### Negative and Risks

- Composition code grows with the number of dependencies.
- Dependency wiring errors remain possible.
- Object lifecycle management must be handled explicitly.
- Constructors and composition code must evolve together.
- The approach may become cumbersome for a significantly larger dependency graph.

## 7. Architectural Impact

The **High-Level Module Uses View** represents Application-owned repository contracts and Infrastructure implementations.

The **Backend Component Diagram** distinguishes Application Services, Repository Interfaces, and MongoDB Repository Adapters.

The composition boundary connects concrete implementations to the required abstractions.

The planned AI Planning Port follows the same principle: Application defines the abstraction, while Infrastructure supplies the HTTP adapter.

Dependency injection does not change the direction of architectural dependencies.

## 8. Validation

The implementation should demonstrate that:

- Application services do not instantiate concrete MongoDB repositories.
- Required dependencies are supplied explicitly.
- Infrastructure implementations satisfy the expected contracts.
- Controllers receive the application services they use.
- Unit tests can inject fake or mock dependencies.
- Application services can be instantiated without starting MongoDB.
- Dependency composition is maintained in an identifiable location.
