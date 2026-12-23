# Backend

This directory contains the backend application of the LaPrizza Information System, developed using **Node.js and Express**.

The backend exposes REST APIs, implements application workflows and domain business rules, manages data persistence through MongoDB, and integrates with the AI Planning Service.

## Structure

The backend follows a layered architecture:

- `src/presentation/` — REST endpoints, request handling and API validation.
- `src/application/` — Application workflows, use cases and service interfaces.
- `src/domain/` — Domain entities, business rules and domain logic.
- `src/infrastructure/` — Persistence, external integrations and technical implementations.
- `src/main/` — Composition root: dependency-injection container (`container.js`) and Express application (`app.js`).
- `src/server.js` — Process entry point (database connection, bootstrap, HTTP server).

## Layer Rules (Clean Architecture)

Dependencies point inwards ([ADR-0001](../docs/architecture/adr/0001-layered-monolithic-backend.md)); `test/architecture/LayerDependencies.test.js` fails the build when a rule is broken.

| Layer | May depend on | Must not |
|---|---|---|
| `domain/` | nothing outside `domain/` | use frameworks, read `process.env`, set HTTP statuses |
| `application/` | `domain/` | use Mongoose, Express, bcrypt, JWT, or other technical libraries; read `process.env`; set HTTP statuses |
| `presentation/` | `application/`, `domain/` | access models or repositories |
| `infrastructure/` | `application/`, `domain/` | depend on `presentation/` |
| `main/` | all layers | contain business logic |

- Technical capabilities used by use cases are **ports** in `application/interfaces/` (repositories, `TransactionManager`, `IdGenerator`, `PasswordHasher`, `ExternalIdentityProvider`, `ApplicationSettings`, ...), implemented by adapters in `infrastructure/`.
- Failures are typed errors (`DomainValidationError`, `ValidationError`, `NotFoundError`, `ConflictError`, ...); only `presentation/middleware/error.middleware.js` maps them to HTTP ([ADR-0006](../docs/architecture/adr/0006-centralized-error-handling.md)). Repositories translate database errors, such as duplicate keys, into these types.
- Controllers call use cases (application services) only.

## Dependency Injection

Dependencies are injected automatically by an [Awilix](https://github.com/jeffijoe/awilix) container ([ADR-0023](../docs/architecture/adr/0023-convention-based-dependency-injection-container.md)). There is no composition code to edit when a class is added, as long as it follows these conventions:

- Put the class in a registered location (see [ADR-0023](../docs/architecture/adr/0023-convention-based-dependency-injection-container.md) §4.1), for example `application/**/*Service.js`, `infrastructure/database/repositories/`, or `presentation/controllers/`.
- Export exactly one class (`module.exports = MyClass`).
- The class is registered as its camelCase name; Infrastructure adapters drop their technology prefix so that they match the port name: `MongoProductRepository` → `productRepository`, `BcryptPasswordHasher` → `passwordHasher`, `CreateProductService` → `createProductService`.
- Request dependencies by naming constructor parameters after them, either positionally (`constructor(productRepository)`) or destructured (`constructor({ productRepository })`).
- To expose a new router, add an entry to `src/presentation/http/routes.js`; protected routes use `routeGuards.authenticate` and `routeGuards.authorize(...roles)`.

`test/main/CompositionRoot.test.js` resolves every registered component, so a wiring error fails the test suite.

## Architecture

For architectural details, see:

- [Backend Component Views](../docs/architecture/views/) (authentication, catalogue, restaurant operations, planning)
- [Module Decomposition View](../docs/architecture/views/05-module-decomposition.md)
- [Module Uses View](../docs/architecture/views/06-module-uses.md)
- [Architecture Decision Records](../docs/architecture/adr/)