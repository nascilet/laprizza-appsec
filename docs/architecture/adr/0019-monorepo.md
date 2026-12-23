# ADR-0019: Monorepo Repository Strategy

**Status:** Accepted

**Decision Scope:** Source Code Organization and Repository Management

## 1. Context and Problem

The LaPrizza project consists of multiple application components developed using different technologies, including an Angular Single-Page Application, a Node.js/Express Backend REST API, and a SWI-Prolog planning service.

These components must be integrated into a coherent system while supporting parallel development, automated testing, and coordinated delivery throughout the project.

The team currently maintains the application components, technical documentation, and development workflows within a common GitHub repository.

As the system evolves, the team must determine whether to preserve this repository structure or separate the components into multiple repositories.

The selected approach must support independent component development while minimizing coordination overhead and maintaining consistency between shared interfaces and integration requirements.

This decision concerns repository organization rather than the internal architecture or runtime deployment boundaries of the application components.

## 2. Decision Drivers

- Support parallel development across application components.
- Simplify integration between frontend, backend, and planning service.
- Maintain consistency between related code and interface changes.
- Enable independent builds and automated tests.
- Integrate with the existing GitHub development workflow.
- Support coordinated code reviews and Pull Requests.
- Centralize architecture documentation and integration contracts.
- Minimize repository administration and maintenance overhead.
- Support reproducible integration and deployment workflows.
- Remain appropriate for the project's team size and academic scope.

## 3. Considered Alternatives

### Alternative A — Monorepo

Maintain all application components, infrastructure configuration, and project documentation in a single GitHub repository.

Each component retains its own directory structure, dependencies, build procedures, and tests.

**Advantages:**

- Provides a single source of truth for the integrated system.
- Simplifies coordinated changes across multiple components.
- Allows related frontend, backend, and planning changes to be reviewed together.
- Centralizes architecture documentation and interface contracts.
- Supports unified CI/CD workflows with component-specific validation.
- Reduces repository administration and coordination overhead.
- Simplifies tracking of the integrated system's state at a given commit.

**Disadvantages:**

- Repository size may increase as the project evolves.
- Changes to shared configuration can affect multiple components.
- CI/CD workflows must distinguish component-specific validation tasks.
- Repository permissions are shared across components.
- Requires consistent directory organization and development conventions.

### Alternative B — Multirepo

Maintain separate GitHub repositories for the frontend, backend, planning service, and potentially infrastructure configuration.

Each repository would have its own development workflow, CI/CD configuration, and version history.

**Advantages:**

- Provides stronger repository-level separation between components.
- Allows independent repository permissions and access control.
- Supports independent release and versioning workflows.
- Reduces the scope of each repository to a specific component.
- Allows teams to maintain component-specific development conventions.

**Disadvantages:**

- Cross-component changes require coordination across multiple repositories.
- Related changes may require multiple Pull Requests.
- Interface compatibility becomes more difficult to track.
- Integration testing requires coordinating versions from different repositories.
- Architecture documentation and shared contracts may become fragmented.
- Introduces additional repository and pipeline maintenance.
- Increases coordination overhead for the current project team.

### Alternative C — Hybrid Repository Strategy

Maintain the main application components in a common repository while separating selected components, such as the planning service or infrastructure configuration, into independent repositories.

**Advantages:**

- Preserves centralized development for closely related components.
- Allows selected components to have independent repository management.
- Can support future separation of components with different development lifecycles.
- Provides flexibility when component ownership or operational requirements change.

**Disadvantages:**

- Introduces additional coordination between repositories.
- Requires defining and maintaining criteria for repository separation.
- Creates different development workflows across components.
- Complicates integration testing and version compatibility.
- Provides limited practical benefit for the current project scope.

## 4. Decision

The team adopts a **monorepo strategy** for the LaPrizza project.

The Angular frontend, Node.js/Express backend, SWI-Prolog planning service, infrastructure configuration, and architecture documentation will be maintained in a single GitHub repository.

The repository will preserve clear directory boundaries between the application components.

The main repository structure will include:

- `frontend/`: Angular SPA and associated frontend functionality.
- `backend/`: Node.js/Express REST API and backend business functionality.
- `planning-service/`: SWI-Prolog planning functionality.
- `docs/`: architecture documentation, technical decisions, and interface specifications.
- `infra/`: deployment configuration and operational scripts, as these are introduced.

Each application component will retain its own dependencies, build procedures, and automated tests.

GitHub Actions will support component-specific Continuous Integration jobs, allowing frontend, backend, and planning service validation to be executed independently.

Changes affecting multiple components may be implemented and reviewed within the same Pull Request, allowing related interface modifications to remain coordinated.

The repository will maintain a common version history for the integrated system while allowing individual components to be built and packaged separately.

This decision concerns **source code organization and development coordination**, not the internal architecture or deployment boundaries of the application components.

The Backend REST API will remain a modular monolith, as established in ADR-0001.

The SWI-Prolog planning service will remain an independent application component, as established in the corresponding planning service ADR.

The deployment and runtime architecture will be addressed separately in ADR-0020.

## 5. Rationale

The main reason for this decision is that **LaPrizza is developed as an integrated system by a single project team, with frequent dependencies between application components**.

Frontend functionality depends on backend REST interfaces, while planning functionality requires integration with business data exposed through the backend.

Changes to these interfaces may require coordinated modifications across multiple components.

A monorepo allows such changes to be implemented, reviewed, and validated within a common development workflow.

It also provides a consistent location for architecture documentation, interface specifications, and integration-related configuration.

Although a multirepo strategy would provide stronger repository-level separation, it would introduce additional coordination and maintenance requirements without a demonstrated need for independent repository ownership.

A hybrid approach could provide flexibility, but it would also introduce inconsistent repository workflows and additional integration complexity.

The selected approach preserves independent component development through directory boundaries, separate dependencies, and component-specific CI jobs.

The team therefore prioritizes **integration consistency, coordinated development, and manageable repository maintenance**.

## 6. Consequences

### Positive

- Centralized source code and documentation for the integrated system.
- Simplified coordination of cross-component changes.
- Related changes can be reviewed within a single Pull Request.
- Consistent version history across application components.
- Centralized architecture decisions and interface contracts.
- Support for component-specific automated validation.
- Reduced repository administration overhead.
- Easier identification of the complete system state associated with a commit.
- Compatibility with automated integration and deployment workflows.

### Negative and Risks

- The repository may grow as additional functionality is introduced.
- Shared configuration changes may affect multiple components.
- CI/CD workflows require component-aware configuration.
- Repository-level permissions cannot be independently assigned to each component.
- Developers must maintain clear directory and ownership boundaries.
- Integration tests remain necessary to detect incompatibilities between components.
- A common repository history does not eliminate the need to manage component dependencies and deployment compatibility.

## 7. Architectural Impact

The **Repository Structure** must clearly distinguish the frontend, backend, planning service, documentation, and infrastructure configuration.

The **Development Workflow** must support coordinated Pull Requests and consistent branch management across application components.

The **CI/CD Architecture**, defined in ADR-0018, must support independent validation of the main application components while preserving integrated system validation.

The **High-Level Module Decomposition** and **High-Level Module Uses View** must remain consistent with the logical dependencies between components.

The **Backend Component Diagram** remains governed by ADR-0001, which establishes the modular monolith architecture using Clean Architecture and Domain-Driven Design principles.

The **C4 Container Diagram** must continue to distinguish independently executable application components, regardless of their shared source repository.

The deployment and runtime configuration of these components is addressed separately in ADR-0020.

This decision does not introduce new application services or modify existing service responsibilities.

## 8. Validation

The implementation should demonstrate that:

- All main application components are maintained within the common GitHub repository.
- Each component has a clearly defined directory structure.
- Frontend and backend dependencies can be installed independently.
- Frontend and backend automated tests can execute independently.
- Planning service validation can execute independently when the corresponding tests are available.
- GitHub Actions supports component-specific CI jobs.
- Required validation failures prevent changes from being merged into the protected main branch.
- Changes affecting multiple components can be implemented and reviewed within a single Pull Request.
- Architecture documentation and integration contracts remain accessible within the repository.
- The integrated system can be built from a consistent repository revision.
- Repository organization does not compromise the architectural boundaries established in ADR-0001 and the planning service ADR.
- The repository structure remains compatible with the automated deployment strategy.
