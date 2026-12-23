# Container View

## 1. Purpose

The Container View describes the high-level technical decomposition of the LaPrizza Information System into independently identifiable applications, services, and data stores.

It identifies the main responsibilities of each container, the technologies selected to implement them, and the communication mechanisms used between containers.

This view refines the System Context View by showing **how the LaPrizza Information System is internally organized**, without detailing the individual software components or modules within each container.

The view follows the C4 Model's Container level of abstraction.

## 2. Primary Presentation

The following C4 Container Diagram illustrates the main containers of the LaPrizza Information System, their responsibilities, and their interactions with users and other containers.

![LaPrizza Container Diagram](../diagrams/svg/container.svg)

**PlantUML source:** [container.puml](../diagrams/puml/container.puml)

The diagram represents four containers within the LaPrizza system boundary: the Web Application, Backend API, Database, and AI Planning Service.

## 3. Element Catalog

### 3.1 Containers

The LaPrizza Information System is decomposed into the following containers:

| Container | Technology | Responsibility |
|---|---|---|
| **Web Application** | Single-Page Application (SPA), Three.js | Provides user interfaces for customers, restaurant staff, managers, and administrators. Supports catalogue browsing, restaurant operations, and interactive 3D visualization of the active kitchen layout. |
| **Backend API** | Node.js, Express | Exposes REST APIs, handles authentication and authorization, coordinates application workflows, enforces domain rules, and integrates with persistence and planning services. |
| **Database** | MongoDB | Persists users, customers, catalogue, stock, kitchen configurations, forecasts, supplier scenarios, and planning results managed by the backend. |
| **AI Planning Service** | SWI-Prolog | Performs BOM and requirements planning calculations. Retrieves the business data it needs from the Backend API and returns the results through an HTTP interface. |

Each container has a distinct responsibility within the system.

The Web Application handles user interaction and presentation. The Backend API coordinates business operations and enforces domain rules. The Database provides persistence, while the AI Planning Service handles specialized planning calculations.

### 3.2 Relationships and Interfaces

The following table describes the communication paths represented in the Container Diagram.

| Source | Destination | Interface / Technology | Interaction |
|---|---|---|---|
| Customer | Web Application | HTTPS | Browses the catalogue, customizes pizzas, and places orders. |
| Restaurant Staff | Web Application | HTTPS | Performs daily restaurant operations. |
| LaPrizza Manager | Web Application | HTTPS | Manages restaurant resources and operational planning. |
| System Administrator | Web Application | HTTPS | Accesses system administration functionality. |
| Web Application | Backend API | REST / JSON over HTTP(S) | Invokes application operations and exchanges data. |
| Backend API | Database | Mongoose / MongoDB driver | Reads and writes persistent application data. |
| Backend API | AI Planning Service | HTTP / JSON | Requests planning calculations and receives the results (AI05). |
| AI Planning Service | Backend API | HTTP / JSON, service token | Retrieves BOM definitions, forecasts, stock snapshots, and supplier scenarios (AI06). |

The arrows in the diagram identify the initiating side of each interaction. Responses are returned through the corresponding communication mechanism.

### 3.3 Provided and Consumed Interfaces

The containers expose and consume interfaces according to their architectural responsibilities.

| Container | Provided Interface | Consumed Interface |
|---|---|---|
| **Web Application** | Browser-based user interface | Backend REST API |
| **Backend API** | REST / JSON API, including read-only planning data endpoints | MongoDB persistence interface; AI Planning Service HTTP API |
| **Database** | MongoDB database interface | None represented |
| **AI Planning Service** | HTTP / JSON planning API | Backend planning data endpoints (AI06) |

The Backend API owns the application's public REST API and coordinates access to internal services.

The Database and AI Planning Service do not expose interfaces directly to the Web Application. Their capabilities are accessed through the Backend API.

The exact REST endpoints, request and response schemas, and planning-service contracts are defined at a more detailed design level and are not specified by this view.

## 4. Architectural Decisions and Constraints

The container decomposition reflects the architectural decisions adopted for LaPrizza.

### 4.1 Separation of Responsibilities

The system separates presentation, business operations, persistence, and planning into distinct containers.

- The **Web Application** is responsible for user interaction, client-side presentation, and 3D visualization.
- The **Backend API** is responsible for application workflows, authentication, authorization, and enforcement of domain rules.
- The **Database** is responsible for persistent storage.
- The **AI Planning Service** is responsible for BOM, material requirements and supplier-selection calculations. Food preparation scheduling belongs to a later increment.

This separation keeps presentation concerns independent from backend business logic and isolates planning algorithms from the main application.

### 4.2 Backend Architecture

The Backend API is implemented using Node.js and Express and follows a modular monolithic architecture organized according to Clean Architecture and Domain-Driven Design principles.

Its internal structure separates Presentation, Application, Domain, and Infrastructure responsibilities.

The Backend Components View describes this decomposition in greater detail.

### 4.3 Data Ownership and Persistence

The Backend API is the only application container responsible for accessing and modifying the MongoDB database.

The Web Application does not access the database directly, and the AI Planning Service does not maintain a direct database connection.

The Backend API uses Mongoose to interact with MongoDB and is responsible for coordinating persistence operations.

This arrangement centralizes data access and preserves the backend's responsibility for domain consistency.

### 4.4 AI Planning Integration

The AI Planning Service is a separate SWI-Prolog service that exposes planning functionality through an HTTP / JSON interface.

The Backend API requests a calculation and identifies its inputs (for example, the forecast and the supplier scenario). The planning service then retrieves the business data from read-only backend endpoints, authenticated with a service token (pull model, AI06), and returns the results.

The planning service never queries the application's database directly, so the backend remains the only owner of persistent data.

At the backend component level, this integration is designed around an application-owned planning port and an infrastructure adapter responsible for HTTP communication.

Both directions are implemented: the Backend API requests calculations (AI05) and the planning service retrieves their data (AI06).

### 4.5 Communication and Security

The Web Application communicates with the Backend API using REST and JSON over HTTP(S).

Authentication and role-based authorization are enforced by the backend for protected operations.

Communication between the Backend API and the AI Planning Service uses HTTP / JSON inside the deployment network; the planning service is not published outside it. MongoDB access uses the database driver through Mongoose.

Transport security and deployment-specific network configuration must be addressed in the deployment architecture. The diagram's protocol labels do not, by themselves, establish the security configuration of every environment.

## 5. Related Documentation

- [System Context View](01-system-context.md) — identifies the LaPrizza system boundary and its main actors.
- [Context Map](../../domain/context-map.md) — identifies the logical domain boundaries that the application containers host.
- [Kitchen Visualization View](kitchen-visualization-view.md) and [AI Planning Service View](ai-planning-service-view.md) — detail the ports and adapters inside the specialized modules.
- Backend component views — detail the internal organization and responsibilities of the Backend API:
  [Authentication and Customer Management](backend-authentication-customer-management-view.md),
  [Product, Pizza and Catalogue](backend-product-pizza-catalogue-view.md),
  [Restaurant Operations](backend-restaurant-operations-view.md), and
  [Planning and Optimization](backend-planning-optimization-view.md).
- [ADR-0001: Backend Architecture](../adr/0001-layered-monolithic-backend.md) — records the modular monolithic backend architecture.
- [ADR-0003: Persistence](../adr/0003-persistence.md) — documents the persistence technology decision.
- [ADR-0004: API Communication](../adr/0004-api-communication.md) — documents the REST / JSON communication decision.
- [ADR-0013: AI Planning Service](../adr/0013-ai-planning-service.md) — documents the separation and integration of the planning service.
