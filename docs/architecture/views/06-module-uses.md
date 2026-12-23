# Module Uses View

## 1. Purpose

The Module Uses View describes the principal dependencies between software modules of the LaPrizza Information System.

Its purpose is to identify which modules depend on functionality provided by other modules, clarify dependency direction, and document the architectural rationale behind these relationships.

This view complements the [Module Decomposition View](05-module-decomposition.md), which describes module containment and responsibilities, by focusing on dependencies and the contracts through which modules interact.

The view represents architecturally significant relationships rather than every internal source-code dependency.

## 2. Primary Presentation

![LaPrizza Module Uses Diagram](../diagrams/svg/module-uses.svg)

**Figure 1 — High-Level Module Uses View of the LaPrizza Information System.**

PlantUML source: [module-uses.puml](../diagrams/puml/module-uses.puml).

Dashed arrows marked `<<use>>` represent dependencies in which the source module relies on functionality provided by the target module.

Arrows marked `<<implement>>` represent the implementation of contracts defined by another module.

Labels such as `planned` identify dependencies that are not implemented yet.

The diagram represents static module dependencies and should not be interpreted as a runtime execution sequence.

## 3. Element Catalog

### 3.1 Modules

The view includes modules from the three principal software containers of the LaPrizza Information System.

| System | Modules |
|---|---|
| **Web Application (Angular SPA)** | Features, Layout, Core, Shared, Application Routing |
| **Backend API (Node.js, Express)** | Presentation, Application, Domain, Infrastructure, Composition Root (main) |
| **AI Planning Service (SWI-Prolog)** | HTTP Interface, Planning Application, Backend Data Client, Planning Facts & Knowledge, Planning Rules |

The diagram also identifies selected submodules where their dependencies are architecturally relevant, including frontend features and supporting services, as well as Application-owned backend contracts.

The responsibilities and hierarchical organization of these modules are documented in the [Module Decomposition View](05-module-decomposition.md).

### 3.2 Module Relationships

#### 3.2.1 Frontend Dependencies

The frontend follows a component-based architecture with separation of concerns, as established by ADR-0011.

Its dependencies support feature-oriented organization, shared presentation functionality, application-wide services, and centralized backend communication.

| Source Module | Target Module | Relationship | Rationale |
|---|---|---|---|
| Application Routing | Customer Layout, Management Layout | `<<use>>` | Associates routes with their layout. |
| Application Routing | Authentication & Access Control | `<<use>>` | Protects routes with guards based on the user roles. |
| Customer Layout, Management Layout | Internationalization | `<<use>>` | Translate the shared layout elements. |
| Features | Services | `<<use>>` | Use application services for backend data and shared state. |
| Features | User Feedback | `<<use>>` | Show success and error messages and confirmation dialogs. |
| Features | Internationalization | `<<use>>` | Translate the feature pages. |
| Authentication (feature) | Authentication & Access Control | `<<use>>` | Starts and ends sessions and reads the session state. |
| Services | API | `<<use>>` | Access backend functionality. |
| API | Authentication & Access Control | `<<use>>` | Adds the session CSRF token to state-changing requests. |
| Features, Layout | Shared | `<<use>>` | Reuse common UI components. |
| API | Backend Presentation | `<<use>>` | Establishes the REST/JSON communication boundary between the frontend and backend. |

These dependencies do not impose a mandatory ViewModel layer. UI components may manage simple local state, while more complex or shared presentation state can be coordinated through dedicated services when justified.

Feature-specific services may remain within their corresponding features rather than being centralized in Core.

In the Kitchen Viewer, Angular invokes a use case with a layout-source port and a scene-factory port. The HTTP reader and the Three.js scene implement these contracts. See the [Kitchen Visualization View](kitchen-visualization-view.md) for the feature's internal dependencies.

#### 3.2.2 Backend Dependencies

The Backend API follows a modular monolithic architecture with dependency boundaries based on Clean Architecture principles.

| Source Module | Target Module | Relationship | Rationale |
|---|---|---|---|
| Presentation | Application | `<<use>>` | Delegates incoming HTTP operations to application use cases. |
| Presentation | Domain | `<<use>>` | Maps domain errors and uses domain values such as roles. |
| Application | Domain | `<<use>>` | Executes workflows using domain entities, aggregates, and business rules. |
| Infrastructure | Ports | `<<implement>>` | Implements the repository, technical service, and AI Planning ports defined by Application. |
| Infrastructure | Domain | `<<use>>` | Maps persistence representations to domain objects. |
| Composition Root (main) | Presentation, Application, Infrastructure | `<<wire>>` | Binds each port to its adapter and builds the application (ADR-0023). |

The direction of these relationships preserves the separation between application logic and technical implementation details.

Application services also depend on their own ports. These internal relationships are not shown as additional arrows because the ports are already represented within the Application module. `test/architecture/LayerDependencies.test.js` checks these directions on every test run.

#### 3.2.3 AI Planning Service Dependencies

The AI Planning Service is designed as an independent SWI-Prolog application.

| Source Module | Target Module | Relationship | Rationale |
|---|---|---|---|
| Backend Infrastructure | AI Planning HTTP Interface | `<<use>>` | Invokes the planning service through HTTP/JSON (AI05). |
| Backend Data Client | Backend Presentation | `<<use>>` | Retrieves the planning data from read-only endpoints with a service token (AI06). |
| HTTP Interface | Planning Application | `<<use>>` | Translates requests and delegates to the BOM and requirements-planning use cases. |
| Planning Application | Planning Facts & Knowledge, Planning Rules | `<<use>>` | Builds request-local facts and evaluates the material planning rules. |
| Backend Data Client | Snapshot reader predicate | `<<implement>>` | Fetches and translates the datasets through HTTP. The service setup binds the concrete predicate to the use cases. |

The Backend API owns the business data; the AI Planning Service retrieves it for each calculation and returns the resulting planning information.

The AI Planning Service does not access MongoDB directly.

Both the calculation requests (AI05) and the data retrieval (AI06) are implemented.

### 3.3 Interfaces and Contracts

The following interfaces and contracts are particularly relevant to the dependencies represented in this view.

| Interface or Contract | Provider / Owner | Consumer or Implementation | Purpose |
|---|---|---|---|
| **Backend REST API** | Backend Presentation | Frontend API | Exposes backend operations to the frontend through REST/JSON. |
| **Repository & Technical Service Ports** | Backend Application | Application services; implemented by Infrastructure | Define persistence, transactions, password hashing, identity provider, email, and configuration independently of their technologies. |
| **AI Planning Port** | Backend Application | Application services; implemented by Infrastructure | Defines planning capabilities independently of the external planning technology. |
| **AI Planning HTTP Interface** | AI Planning Service | Backend Infrastructure | Exposes planning operations through HTTP/JSON. |
| **Planning Data Endpoints** | Backend Presentation | AI Planning Service Backend Data Client | Expose read-only planning datasets (AI06). |
| **Snapshot reader predicate** | Prolog Planning Application | Backend Data Client | Provides a coherent, normalized snapshot for the selected calculation reference. |

The Backend REST API and AI Planning HTTP Interface are communication interfaces exposed across application boundaries.

The ports, including the AI Planning Port, are application-defined abstractions implemented by Infrastructure adapters.

This distinction is important because not all dependencies involve the same type of interface.

In particular, the Application module owns the persistence and planning contracts required by its use cases, while Infrastructure provides their concrete implementations.

## 4. Architectural Constraints and Rationale

### 4.1 Dependency Direction

Module dependencies follow the responsibilities established in the Module Decomposition View.

In the frontend, features and layouts depend on supporting functionality when required. Application Routing references the layouts associated with application routes, while the API module encapsulates communication with the backend.

The frontend does not require mandatory View, ViewModel, and Model layers. Presentation behavior and state management are organized according to feature complexity and reuse requirements.

In the backend, Presentation depends on Application, and Application depends on Domain and its own abstractions for external capabilities.

Infrastructure implements the technical adapters required by Application.

These dependency directions support separation of concerns, maintainability, and testability.

### 4.2 Dependency Inversion

The backend applies the Dependency Inversion Principle through contracts owned by Application.

Ports define the persistence and technical capabilities required by application services, and the AI Planning Port defines the planning capabilities required by application workflows.

Infrastructure provides the corresponding technical implementations.

As a result, Application does not need to depend directly on Infrastructure, Mongoose, MongoDB, or the SWI-Prolog HTTP client.

A convention-based dependency-injection container in the composition root connects each port to its adapter (ADR-0023).

### 4.3 Communication Boundaries

Communication between the Web Application and Backend API occurs through REST/JSON.

The frontend API module encapsulates these interactions, keeping HTTP communication separate from UI rendering and Three.js visualization.

Communication between the Backend API and AI Planning Service occurs through HTTP/JSON in both directions: the planning service retrieves data from the backend, and the backend requests calculations from it.

The planning service does not communicate directly with the frontend and does not access MongoDB.

MongoDB integration remains the responsibility of backend Infrastructure, as detailed in the [Container View](03-container.md) and the backend component views ([Authentication & Customer Management](backend-authentication-customer-management-view.md), [Product & Pizza Catalogue](backend-product-pizza-catalogue-view.md), [Restaurant Operations](backend-restaurant-operations-view.md), [Planning & Optimization](backend-planning-optimization-view.md)).

### 4.4 Planned and Conditional Dependencies

The diagram represents the intended architecture and includes relationships that may not yet be implemented.

Pizza Customization and its dependencies are planned.

Forecast and supplier configuration, stored forecast executions, and persisted BOM calculations are available in Sprint 2. Food preparation scheduling remains planned.

### 4.5 Scope and Simplification

This view intentionally focuses on architecturally significant dependencies.

It does not represent every function call, class import, service reference, or dependency-injection registration.

Detailed module responsibilities and containment are documented in the [Module Decomposition View](05-module-decomposition.md).

Detailed backend component interactions are documented in the backend component views ([Authentication & Customer Management](backend-authentication-customer-management-view.md), [Product & Pizza Catalogue](backend-product-pizza-catalogue-view.md), [Restaurant Operations](backend-restaurant-operations-view.md), [Planning & Optimization](backend-planning-optimization-view.md)).

The Frontend Component Diagram provides additional detail about UI components, Three.js visualization, presentation-state coordination, and data access.

This separation avoids duplicating the same information across architectural views while preserving the dependencies and contracts necessary to understand the system.

## 5. Related Documentation

- [System Context View](01-system-context.md)
- [Container View](03-container.md)
- [Backend Authentication & Customer Management Component View](backend-authentication-customer-management-view.md)
- [Backend Product & Pizza Catalogue Component View](backend-product-pizza-catalogue-view.md)
- [Backend Restaurant Operations Component View](backend-restaurant-operations-view.md)
- [Backend Planning & Optimization Component View](backend-planning-optimization-view.md)
- [AI Planning Service View](ai-planning-service-view.md)
- [Kitchen Visualization View](kitchen-visualization-view.md)
- [Context Map](../../domain/context-map.md)
- [Module Decomposition View](05-module-decomposition.md)
- [ADR-0001 — Layered Monolithic Backend](../adr/0001-layered-monolithic-backend.md)
- [ADR-0004 — API Communication](../adr/0004-api-communication.md)
- [ADR-0023 — Convention-Based Dependency Injection Container](../adr/0023-convention-based-dependency-injection-container.md) (supersedes ADR-0008)
- [ADR-0011 — Component-Based Frontend Architecture with Separation of Concerns](../adr/0011-frontend-component-architecture.md)
- [ADR-0013 — AI Planning Service](../adr/0013-ai-planning-service.md)
