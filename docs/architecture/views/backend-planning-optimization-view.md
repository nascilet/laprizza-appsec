# Backend Planning & Optimization — Component View

## 1. Purpose

The Backend Planning & Optimization Component View describes the internal architectural organization of the LaPrizza Backend API components responsible for planning, forecasting, requirements calculation, and food preparation scheduling.

It refines the Container View by identifying the components involved in coordinating planning operations, obtaining relevant business information, and communicating with the dedicated AI Planning Service.

The view follows the backend's **Clean Architecture** and **Domain-Driven Design (DDD)** principles, separating HTTP communication, application workflows, persistence, and external service integration.

The diagram represents logical architectural components rather than individual classes, files, or implementation details.

## 2. Primary Presentation

The planning components take part in two independent flows, shown in separate C4 Component Diagrams so that each one reads in a single direction.

### 2.1 Configuration and Execution (WEB07, AI05)

The Manager prepares the planning inputs (consumption forecasts and supplier scenarios), exports the products, and requests planning calculations. The backend invokes the AI Planning Service and stores the results.

![LaPrizza Backend Planning - Configuration and Execution](../diagrams/svg/backend_planning_optimization_component.svg)

**PlantUML source:** [backend_planning_optimization_component.puml](../diagrams/puml/backend_planning_optimization_component.puml)

### 2.2 Planning Data for the AI Planning Service (AI06)

For each calculation, the AI Planning Service makes read-only requests authenticated with a service token (the AI06 pull model). The dataset service reads the inputs captured for a BOM calculation or forecast execution. A demo reference uses the configured simulation data when enabled. All datasets for a run share a `snapshotId`.

![LaPrizza Backend Planning - Planning Data](../diagrams/svg/backend_planning_data_component.svg)

**PlantUML source:** [backend_planning_data_component.puml](../diagrams/puml/backend_planning_data_component.puml)

### 2.3 Pizza Preparation Scheduling (AI07)

The Manager requests a proposed schedule for the open order groups. The backend captures one immutable planning input snapshot, sends its identifier to the AI Planning Service, which reads the snapshot with its service token, and validates the returned schedule against the shared contract `laprizza.preparation-planning/v1` before returning it ([ADR-0025](../adr/0025-preparation-planning-contract.md)). The schedule is returned as Proposed; saving and activating it belongs to BCK14. To revise a plan after new work, a special pizza or a resource disruption (AI08), the same request carries the previous result as `baseline`, and optionally simulated special pizzas, which join the snapshot as a synthetic group; the result then compares both plans over the same groups, and confirming the revision belongs to BCK15.

![LaPrizza Backend Planning - Pizza Preparation Scheduling](../diagrams/svg/backend_preparation_scheduling_component.svg)

**PlantUML source:** [backend_preparation_scheduling_component.puml](../diagrams/puml/backend_preparation_scheduling_component.puml)

**Implementation status (Sprint 2)** — forecast and supplier configuration, product export, dataset retrieval and planning execution are implemented. The backend saves results and failures for forecast executions and BOM calculations. The direct AI05 calculation endpoints also support demo runs and return their results in the response.

Product management, pizza configuration, and stock management are represented as supporting application services because they provide information required by planning. Their internal responsibilities are described in the corresponding backend component views.

## 3. Element Catalog

### 3.1 Components and Responsibilities

The planning and optimization functionality is organized into the following logical components.

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Planning Configuration API** | Express REST API | Manages consumption forecasts and supplier scenarios, and exports product JSON for the Manager (WEB07). |
| **Planning API** | Express REST API | Exposes planning execution and result endpoints for the Manager (AI05). |
| **Planning Data API** | Express REST API | Exposes read-only datasets and confirmed supplier offers to the AI Planning Service (AI06). |
| **Planning Dataset Service** | Application Service | Reads the datasets saved with executions and BOM calculations, or loads an enabled demo scenario. |
| **Security & Request Validation** | Express Middleware | Enforces authentication, authorization (Manager role or service token), and HTTP request validation. |
| **Consumption Forecast Service** | Application Service | Validates and versions daily consumption forecasts. |
| **Supplier Scenario Service** | Application Service | Validates, imports, and confirms supplier scenarios. |
| **Planning Management Services** | Application Services | Capture coherent inputs, invoke calculations, record outcomes and coordinate explicit operational BOM confirmation. |
| **Product Management Service** | Application Service | Provides product information. |
| **Pizza Configuration Service** | Application Service | Provides pizza definitions and the BOM derived from them. |
| **Stock Management Service** | Application Service | Provides stock information. |
| **Preparation Schedule API** | Express REST API | Exposes `POST /api/planning/schedules` to the Manager (AI07, WEB09, WEB11). |
| **Request Preparation Schedule Service** | Application Service | Captures a planning input snapshot and requests the schedule through the planning port; the HTTP adapter validates the result against the planning contract. |
| **Planning Input Snapshot Service** | Application Service | Combines the open order groups, the active kitchen revision, availability and timing rules in one immutable snapshot, and serves it to the AI Planning Service. |
| **Planning Contract Validator** | JSON Schema | Validates schedules against `laprizza.preparation-planning/v1`. |
| **AI Planning HTTP Adapter** | HTTP / JSON | Invokes the SWI-Prolog planning service (`/bom`, `/planning` and `/schedule`). |
| **Persistence Adapters** | Mongoose / Repositories | Provides access to planning-related application data stored in MongoDB. |

The backend sends a calculation reference to the AI Planning Service. For a saved run this is the execution or BOM calculation ID, and the captured inputs identify the forecast, stock, BOM, and supplier scenario used. Prolog reads the datasets from the Planning Data API and returns the result.

Every API delegates to Application services; no API accesses the persistence adapters directly.

### 3.2 External Elements

The diagram identifies three external containers that interact with the planning and optimization components.

| External Element | Technology | Interaction |
|---|---|---|
| **Web Application** | Angular / Three.js | Manages forecasts and supplier scenarios, and requests planning operations through REST / JSON. |
| **Database** | MongoDB | Stores planning-related application data accessed through persistence adapters. |
| **AI Planning Service** | SWI-Prolog | Retrieves the planning data from the backend and performs BOM and requirements planning calculations. |

These elements are external to the Backend API container but belong to the overall LaPrizza Information System.

The Backend API acts as the intermediary between the Web Application and the AI Planning Service, preventing the frontend from depending directly on the planning technology.

### 3.3 Relationships and Dependencies

The following table describes the relationships represented in the two component diagrams.

| Source | Destination | Relationship |
|---|---|---|
| Web Application | Planning Configuration API | Manages forecasts and supplier scenarios through REST / JSON. |
| Web Application | Planning API | Requests planning operations through REST / JSON. |
| Planning Configuration API, Planning API | Security & Request Validation | Require an authenticated Manager. |
| Planning Data API | Security & Request Validation | Requires the AI service token. |
| Planning Configuration API | Consumption Forecast Service, Supplier Scenario Service | Invokes forecast and supplier scenario operations. |
| Planning Configuration API | Product Management Service | Exports products as JSON. |
| Planning API | Planning Management Services | Invokes planning operations. |
| Planning Management Services | AI Planning HTTP Adapter | Request calculations through the application-owned planning port. |
| AI Planning HTTP Adapter | AI Planning Service | Requests calculations and receives results through HTTP / JSON. |
| AI Planning Service | Planning Data API | Retrieves the planning business data through HTTP / JSON. |
| Planning Data API | Planning Dataset Service, Supplier Scenario Service | Reads data for the referenced run or demo, and serves offers for a confirmed supplier scenario. |
| Consumption Forecast Service, Supplier Scenario Service, Planning Management Services, Planning Dataset Service | Persistence Adapters | Use repositories to create and read planning-related data and captured inputs. |
| Persistence Adapters | Database | Reads and writes persistent data through MongoDB. |

These relationships illustrate the logical dependencies between planning components and supporting services.

The planning components reuse the existing product, pizza configuration, and stock services instead of duplicating their logic.

The AI Planning HTTP Adapter isolates communication with the SWI-Prolog service from the application-level planning logic.

### 3.4 Provided and Required Interfaces

The following table summarizes the main interfaces exposed and consumed by the components.

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Planning Configuration API** | Forecast, supplier scenario, and product export REST endpoints | Consumption Forecast Service; Supplier Scenario Service; Product Management Service; Security & Request Validation |
| **Planning API** | Planning execution and result REST endpoints | Planning Management Services; Security & Request Validation |
| **Planning Data API** | Read-only planning dataset endpoints and confirmed supplier offers | Planning Dataset Service; Supplier Scenario Service; Security & Request Validation |
| **Planning Dataset Service** | Captured or demo dataset access | Execution, BOM calculation and scenario repository ports |
| **Consumption Forecast Service** | Forecast operations | Persistence Adapters |
| **Supplier Scenario Service** | Supplier scenario operations | Persistence Adapters |
| **Planning Management Services** | Planning coordination, result access and operational confirmation | Planning, execution, BOM calculation and data repository ports |
| **Product, Pizza Configuration, and Stock Management Services** | Product, BOM, and stock information operations | Domain rules and their repositories |
| **Security & Request Validation** | Authentication, authorization, and request validation middleware | Session, service token, and validation rules |
| **AI Planning HTTP Adapter** | Planning service integration operations | AI Planning Service HTTP / JSON interface |
| **Persistence Adapters** | Planning-related persistence operations | MongoDB persistence interface |

These interfaces represent logical architectural contracts.

They do not necessarily correspond to individual JavaScript interfaces, classes, or independently deployed services.

The exact REST endpoints, method signatures, and exchanged data structures are defined at a more detailed design level.

## 4. Architectural Decisions and Constraints

### 4.1 Separation of Responsibilities

The backend follows a modular monolithic architecture organized according to Clean Architecture and DDD principles.

The planning and optimization components distinguish the following responsibilities:

- **APIs:** the Planning Configuration API and the Planning API serve the SPA; the Planning Data API serves the AI Planning Service.
- **Application services:** validate forecasts and supplier scenarios, and coordinate planning workflows and results.
- **AI Planning HTTP Adapter:** handles communication with the external planning service.
- **Persistence Adapters:** provide access to planning-related persistent data.

This separation prevents HTTP communication, persistence details, and external planning technology from being embedded directly in application workflows.

### 4.2 Planning Coordination and Business Information

Forecast and supplier scenario services manage the inputs prepared by the Manager. When a run starts, the planning application captures the relevant versions, catalogue data and stock. The dataset builder translates pizza sizes, recipes, production mode and sales quantities into the published planning representation. Prolog owns BOM expansion and requirements calculation. The Planning Data API reads the captured inputs of a run, so changes after capture cannot change the meaning of its outcome.

### 4.3 AI Planning Service Integration

Planning calculations are delegated to the dedicated AI Planning Service implemented using SWI-Prolog.

The Backend API communicates with this service through the AI Planning HTTP Adapter using HTTP / JSON.

The adapter separates the application-level planning workflow from the communication protocol and implementation technology of the planning service.

The backend sends the reference and parameters of the calculation. The AI Planning Service retrieves the matching datasets from the Planning Data API, authenticated with a service token, and performs the BOM and requirements planning calculations.

The Web Application does not communicate directly with the AI Planning Service.

### 4.4 Dependency Inversion and External Service Isolation

The backend architecture applies dependency inversion to reduce coupling between application workflows and infrastructure technologies.

The AI Planning HTTP Adapter represents the infrastructure integration responsible for communicating with SWI-Prolog.

The diagram emphasizes the runtime collaboration between the Planning Management Service and the adapter. The underlying planning contract and dependency assembly mechanisms are described in the corresponding architectural decisions.

This separation supports isolated testing and allows external service integration details to evolve without requiring changes to the main planning workflows.

### 4.5 Authentication and Request Validation

Planning operations are exposed through the Planning API and are subject to the backend's security and validation mechanisms.

Security & Request Validation is responsible for enforcing authentication, authorization, and HTTP request validation policies.

The backend remains responsible for restricting access to protected planning operations, independently of frontend access controls.

Input validation is separated from the domain rules and constraints applied during planning operations.

### 4.6 Persistence and Data Ownership

Planning-related application data is accessed through Persistence Adapters using Mongoose and MongoDB.

The Planning Management Service coordinates persistence operations through the repository mechanisms represented by these adapters.

The Backend API retains responsibility for persistent application data and domain consistency.

The AI Planning Service obtains business data through the Planning Data API. Explicit confirmation of an eligible operational BOM calculation records stock withdrawals through the Backend API. Purchase proposals from a forecast execution stay in the result.

This arrangement maintains a clear separation between application data management and planning computation.

### 4.7 Error Handling and Service Communication

The backend's centralized error-handling strategy applies to planning-related API operations.

Errors originating from request validation, application workflows, persistence operations, or communication with the AI Planning Service are handled through the backend's established error-handling mechanisms.

The AI Planning HTTP Adapter provides the integration boundary for exchanging requests and responses with the planning service.

This separation prevents service-specific communication concerns from becoming responsibilities of the Planning API or supporting business services.

## 5. Related Documentation

- [Container View](03-container.md) — identifies the Backend API, Database, and AI Planning Service and describes their interactions.
- [AI Planning Service View](ai-planning-service-view.md) — details the Prolog use cases, rule modules, and transport adapters.
- [Context Map](../../domain/context-map.md)
- [Planning Management Domain Model](../../domain/planning-management.md)
- [ADR-0001: Backend Architecture](../adr/0001-layered-monolithic-backend.md) — documents the modular monolithic architecture and its layered organization.
- [ADR-0006: Centralized Error Handling](../adr/0006-centralized-error-handling.md) — defines the backend error-handling strategy.
- [ADR-0007: API and Domain Validation](../adr/0007-separate-api-and-domain-validation.md) — defines the separation between transport validation and domain rules.
- [ADR-0023: Convention-Based Dependency Injection Container](../adr/0023-convention-based-dependency-injection-container.md) — documents dependency assembly and inversion (supersedes ADR-0008).
- [ADR-0013: AI Planning Service](../adr/0013-ai-planning-service.md) — defines the planning service integration and its architectural responsibilities.
