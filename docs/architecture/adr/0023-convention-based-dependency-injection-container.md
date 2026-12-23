# ADR-0023: Convention-Based Dependency Injection Container

**Status:** Accepted

**Decision Scope:** Dependency Management and Application Composition

**Supersedes:** ADR-0008 — Manual Dependency Injection

## 1. Context and Problem

ADR-0008 adopted manual dependency injection: every repository, application service, and controller was instantiated and connected by hand in `backend/src/server.js`. The ADR accepted that this composition code "may become cumbersome for a significantly larger dependency graph" and that it should be reconsidered if the application grew substantially.

That point has been reached. By Sprint 2 the backend has more than 110 components (13 repository adapters, 2 email adapters, about 80 application services and collaborators, and 16 controllers), and `server.js` had grown to more than 1 200 lines that mixed four responsibilities: module imports, object construction, Express configuration with route registration, and server startup.

This produced the problems ADR-0008 anticipated:

- **Wiring errors reached the running system.** `RegisterCustomerAccountService` was not injected into `UserController` (AA03), routes were not registered and the server could not start because of missing modules (BCK04), and `RegisterManagerService` exported an undefined name without being detected.
- **Duplicate and inconsistent construction.** `ProductReferenceValidator`, `GetAvailablePizzaSizesService`, and `SearchProductsService` were created more than once, and some constructors received aliased names (`create`, `getById`, `repository`, `categoryRepository`) that differed from the components they represented.
- **Low cohesion and frequent merge conflicts.** Every User Story edited the same file in several distant places.
- **No automated check of the composition.** The wiring was only exercised by starting the server.

The team must choose how dependencies are constructed and supplied from now on, while preserving the Clean Architecture boundaries established in ADR-0001 and ADR-0008.

## 2. Decision Drivers

- Respect Clean Architecture dependency boundaries: Application depends on ports, Infrastructure provides adapters, and only the composition root knows both.
- Remove repetitive, error-prone composition code.
- Make adding a new use case, adapter, or controller require no change to the composition code.
- Detect wiring errors automatically in CI instead of at runtime.
- Keep Application and Domain code free of framework-specific code (no decorators, no container imports).
- Keep unit tests able to construct any class with fakes, without the container.
- Keep the dependency graph understandable.

## 3. Considered Alternatives

### Alternative A — Keep Manual Dependency Injection, Split into Modules

Keep ADR-0008 but split `server.js` into one composition file per feature.

**Advantages:**
- No new dependency.
- Composition remains fully explicit.

**Disadvantages:**
- Composition code still grows with every component; it is only spread across more files.
- Wiring errors (missing or duplicated constructions, inconsistent names) remain possible and are still only detected at runtime.
- Cross-feature dependencies (for example, catalogue services using product and pizza-size repositories) require passing objects between composition modules.

### Alternative B — Decorator- or Metadata-Based Container (e.g., InversifyJS, TSyringe)

Declare dependencies with decorators or tokens on each class.

**Advantages:**
- Explicit dependency declarations next to each class.
- Rich lifecycle features.

**Disadvantages:**
- Requires TypeScript or transpilation for decorators and `reflect-metadata`; the backend is plain CommonJS JavaScript (ADR-0002).
- Places framework annotations in Application classes, coupling the inner layers to the container.

### Alternative C — Convention-Based Container (Awilix)

Use Awilix, a dependency-injection container for Node.js that resolves dependencies by name, and register classes automatically from their location and class name.

**Advantages:**
- No annotations: classes keep plain constructors and remain unaware of the container.
- Works with plain JavaScript and both constructor styles used in the codebase (positional parameters and a single destructured object).
- New classes are registered automatically when they follow the conventions.
- The whole graph can be resolved in a test, so wiring errors fail CI.
- Singleton lifetimes and strict mode prevent accidental multiple instances and lifetime leaks.

**Disadvantages:**
- Adds a runtime dependency.
- Resolution depends on naming conventions; a misnamed parameter causes a resolution error.
- The wiring is less visible than explicit `new` calls.

## 4. Decision

The team adopts **convention-based dependency injection with Awilix** (`awilix@13.0.5`, pinned) for the LaPrizza Backend API. This decision supersedes ADR-0008.

The backend is composed by a single composition root under `backend/src/main/`:

| File | Responsibility |
|---|---|
| `src/main/container.js` | Builds the container and registers components automatically by convention. |
| `src/main/app.js` | `createApp(container)` builds the Express application: middleware, routes, API documentation, and error handling. It performs no network or database I/O. |
| `src/presentation/http/routes.js` | Route table: the URL prefix of each router and the controllers it receives from the container. |
| `src/server.js` | Process entry point only: builds the container and the application, connects to MongoDB, runs the bootstrap, and starts listening. |

### 4.1 Registration Conventions

Only these modules are registered automatically:

| Layer | Location |
|---|---|
| Application | `application/**/*Service.js`, `*Validator.js`, `*Assembler.js` |
| Infrastructure | `infrastructure/database/repositories/*.js`, `infrastructure/database/adapters/*.js`, `infrastructure/filesystem/repositories/*.js`, `infrastructure/security/*.js`, `infrastructure/email/*.js`, `infrastructure/config/*.js`, `infrastructure/planning/repositories/*Repository.js` |
| Presentation | `presentation/controllers/*.js`, `presentation/middleware/*Middleware.js`, `presentation/security/*.js` |

Each module exports one class, registered under its camelCase name. Infrastructure adapters drop their technology prefix (`Mongo`, `Local`, `Bcrypt`, `Json`, `Google`, `Environment`), so that an Application port and its adapter share the same name; other classes keep their full name:

| Class | Registered as |
|---|---|
| `MongoProductRepository` | `productRepository` |
| `MongoTransactionManager` | `transactionManager` |
| `BcryptPasswordHasher` | `passwordHasher` |
| `GoogleExternalIdentityProvider` | `externalIdentityProvider` |
| `EnvironmentApplicationSettings` | `applicationSettings` |
| `CreateProductService` | `createProductService` |
| `GoogleAuthController` | `googleAuthController` |
| `RouteGuards` | `routeGuards` |

Application port definitions (abstract repositories such as `application/interfaces/*Repository.js` and `application/user/UserRepository.js`) are not matched, so a port name always resolves to its adapter.

### 4.2 Resolution Rules

- A dependency is requested by naming the constructor parameter after the registered component (`constructor(productRepository, pizzaSizeRepository)` or `constructor({ productRepository })`).
- Positional constructors are resolved by parameter name; constructors receiving a single destructured object receive the container. The style is detected automatically.
- A parameter with a default value keeps its default when no component with that name is registered (for example, `generateId = randomUUID`).
- All components are singletons; they are stateless or hold only shared infrastructure clients.
- The container runs in strict mode: resolving an unregistered name fails.
- Loading fails immediately if a matched module does not export a class or if two modules map to the same name.

### 4.3 Only Classes

Every injectable dependency is a class, including technical ports (transactions, identifier generation, password hashing, configuration). There are no explicit registrations; a matched module that does not export a class fails at startup.

Route factories receive their controller and the `routeGuards` (authentication and role authorization) from the route table in `src/presentation/http/routes.js`.

### 4.4 What Does Not Change

- Application and Domain classes do not import Awilix and keep plain constructors.
- Unit tests continue to instantiate classes directly with fakes; they never need the container.
- The direction of architectural dependencies is unchanged: only the composition root references Infrastructure adapters.

## 5. Rationale

The primary reason is that **the dependency graph has outgrown manual composition, and the errors ADR-0008 accepted as a risk have materialized**.

Awilix was selected because it resolves dependencies by name, which matches the naming the backend already used: about 95% of the constructors already named their dependencies after the components they needed. Only five services (a generic `repository` parameter), one validator (`categoryRepository`), and three controllers (aliased keys such as `create` and `getById`) had to be renamed to the names of the components they represent, which also made those classes consistent with the rest of the codebase.

Unlike decorator-based containers, Awilix requires no annotations in the inner layers, which keeps Application and Domain code independent of the framework, as required by Clean Architecture.

The main risk of a container, wiring that is hard to see and only fails at runtime, is addressed by an automated test of the composition root (`test/main/CompositionRoot.test.js`). It resolves every registered component, verifies that every repository resolves to an Infrastructure adapter, and builds the Express application. A wiring error therefore fails CI.

The team therefore prioritizes **consistency, automatic detection of wiring errors, and low maintenance over fully explicit object construction**.

## 6. Consequences

### Positive

- `server.js` was reduced from more than 1 200 lines to about 30; each file of the composition root has a single responsibility.
- New services, adapters, and controllers are available without editing composition code.
- Wiring errors are detected by CI before deployment.
- Each component is created once and shared.
- Dependency names are consistent across layers.
- `createApp(container)` allows the complete application to be tested without starting the HTTP server.

### Negative and Risks

- A new runtime dependency (Awilix) must be maintained.
- Constructor parameter names are now significant; renaming one requires renaming the component or the parameter consistently. The composition-root test detects mismatches.
- Explicit object construction is no longer visible in a single place; the conventions in Section 4 must be known by the team.
- A class placed outside the registered locations, or not following the naming convention, is not available for injection.

## 7. Architectural Impact

The **Module Decomposition View** and **Module Uses View** are unchanged in their dependency directions. The composition root (`backend/src/main/`) is the only module that depends on Application, Infrastructure, and Presentation simultaneously.

The **Backend Component Views** keep distinguishing Application services, repository ports, and MongoDB adapters; the port-to-adapter binding is now established by the naming convention instead of explicit construction.

The AI Planning Port follows the same rule: Application defines the `PlanningService` port and `HttpPlanningService`, registered by convention, implements it. Port definitions are never registered, so a port named like a service cannot shadow its adapter.

## 8. Validation

The implementation demonstrates that:

- `server.js` only starts the process; composition lives in `backend/src/main/`.
- All registered components resolve, and every repository resolves to an Infrastructure adapter (`test/main/CompositionRoot.test.js`).
- The new composition mounts exactly the same 101 routes, in the same order, as the previous manual composition (verified during the migration).
- The application starts, runs the bootstrap, authenticates a user, and serves protected requests.
- Application services do not import Awilix and remain constructible with fakes in unit tests (the existing backend test suite is unchanged in this respect).
