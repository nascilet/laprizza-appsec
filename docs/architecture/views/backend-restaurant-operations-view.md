# Backend Restaurant Operations — Component View

## 1. Purpose

The Backend Restaurant Operations Component View describes the internal architectural organization of the LaPrizza Backend API components responsible for stock management, kitchen configuration, order management, and food preparation.

It refines the Container View by identifying the main components involved in restaurant operations, their responsibilities, interfaces, and dependencies.

The view follows the backend's **Clean Architecture** and **Domain-Driven Design (DDD)** principles, separating HTTP request handling, application workflows, security concerns, and persistence.

The diagram represents logical architectural components rather than individual classes, files, or implementation details.

## 2. Primary Presentation

The following C4 Component Diagram illustrates the restaurant operations components within the Backend API and their interactions with the Web Application and MongoDB database.

![LaPrizza Backend Restaurant Operations Component Diagram](../diagrams/svg/backend_restaurant_operations_component.svg)

**PlantUML source:** [backend_restaurant_operations_component.puml](../diagrams/puml/backend_restaurant_operations_component.puml)

The diagram focuses on the coordination of stock, kitchen configuration, order management, and food preparation operations.

**Implementation status (Sprint 2):** stock management and kitchen configuration are implemented; order management and food preparation are planned for a later sprint and are marked *Planned* in the diagram.

Other backend capabilities, including authentication, customer management, product and pizza catalogue management, and planning, are documented in their respective component views.

## 3. Element Catalog

### 3.1 Components and Responsibilities

The restaurant operations functionality is organized into the following logical components.

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Stock Management API** | Express REST API | Exposes endpoints for consulting stock quantities and performing stock adjustments. |
| **Kitchen Configuration API** | Express REST API | Exposes endpoints for managing kitchen layouts and configurations. |
| **Order Management API** | Express REST API | Exposes endpoints for order creation, consultation, and tracking. |
| **Food Preparation API** | Express REST API | Exposes endpoints for managing preparation tasks and monitoring their progress. |
| **Stock Management Service** | Application Service | Manages stock quantities and adjustments. |
| **Kitchen Configuration Service** | Application Service | Manages kitchen layouts and configurations. |
| **Order Management Service** | Application Service | Manages orders, order items, and customized pizzas. |
| **Food Preparation Service** | Application Service | Coordinates food preparation tasks and tracks their progress. |
| **Security & Request Validation** | Express Middleware | Enforces authentication, authorization, CSRF protection, and HTTP request validation. |
| **Persistence Adapters** | Mongoose / Repositories | Provides access to persistent restaurant operations data. |

The API components receive HTTP requests and delegate application operations to their corresponding services.

The Stock Management Service, Kitchen Configuration Service, and Order Management Service manage their respective business responsibilities.

Food preparation is planned to coordinate preparation activities using information from order management.

Security & Request Validation provides cross-cutting security and validation mechanisms, while Persistence Adapters isolate database-specific operations.

### 3.2 External Elements

The diagram identifies two external containers that interact with the Backend API.

| External Element | Technology | Interaction |
|---|---|---|
| **Web Application** | Angular / Three.js | Sends stock, kitchen configuration, order management, and food preparation requests through REST / JSON. |
| **Database** | MongoDB | Stores stock information, kitchen configurations, orders, and preparation-related data. |

These elements are external to the Backend API container but belong to the overall LaPrizza Information System.

The Web Application communicates with restaurant operations functionality through the exposed REST APIs and does not access MongoDB directly.

### 3.3 Relationships and Dependencies

The following table describes the relationships represented in the component diagram.

| Source | Destination | Relationship |
|---|---|---|
| Web Application | Stock Management API | Requests stock operations through REST / JSON. |
| Web Application | Kitchen Configuration API | Requests kitchen configuration operations through REST / JSON. |
| Web Application | Order Management API | Requests order operations through REST / JSON. |
| Web Application | Food Preparation API | Requests food preparation operations through REST / JSON. |
| Stock Management API | Stock Management Service | Invokes stock management operations. |
| Kitchen Configuration API | Kitchen Configuration Service | Invokes kitchen configuration operations. |
| Order Management API | Order Management Service | Invokes order management operations. |
| Food Preparation API | Food Preparation Service | Invokes food preparation operations. |
| Food Preparation Service | Order Management Service | Obtains order details required for preparation activities. |
| Stock Management API | Security & Request Validation | Applies security policies and request validation. |
| Kitchen Configuration API | Security & Request Validation | Applies security policies and request validation. |
| Order Management API | Security & Request Validation | Applies security policies and request validation. |
| Food Preparation API | Security & Request Validation | Applies security policies and request validation. |
| Stock Management Service | Persistence Adapters | Uses repositories to access stock data. |
| Kitchen Configuration Service | Persistence Adapters | Uses repositories to access kitchen configuration data. |
| Order Management Service | Persistence Adapters | Uses repositories to access order data. |
| Food Preparation Service | Persistence Adapters | Uses repositories to access preparation-related data. |
| Persistence Adapters | Database | Reads and writes persistent data through MongoDB. |

These relationships illustrate the logical dependencies between the components.

The Food Preparation Service obtains order information and kitchen configuration details through their corresponding application services, promoting reuse of existing business capabilities.

The diagram does not prescribe individual HTTP endpoints, repository methods, or implementation-level call sequences.

### 3.4 Provided and Required Interfaces

The following table summarizes the main interfaces exposed and consumed by the components.

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Stock Management API** | Stock consultation and adjustment REST endpoints | Stock Management Service; Security & Request Validation |
| **Kitchen Configuration API** | Kitchen layout and configuration REST endpoints | Kitchen Configuration Service; Security & Request Validation |
| **Order Management API** | Order creation, consultation, and tracking REST endpoints | Order Management Service; Security & Request Validation |
| **Food Preparation API** | Preparation task and progress REST endpoints | Food Preparation Service; Security & Request Validation |
| **Stock Management Service** | Stock management operations | Persistence Adapters |
| **Kitchen Configuration Service** | Kitchen configuration management operations | Persistence Adapters |
| **Order Management Service** | Order and customized pizza management operations | Persistence Adapters |
| **Food Preparation Service** | Food preparation coordination and progress operations | Order Management Service; Kitchen Configuration Service; Persistence Adapters |
| **Security & Request Validation** | Authentication, authorization, CSRF protection, and request validation middleware | Authentication information, authorization policies, and validation rules |
| **Persistence Adapters** | Restaurant operations persistence operations | MongoDB persistence interface |

These interfaces describe logical architectural contracts and responsibilities.

They do not necessarily correspond to individual JavaScript interfaces, classes, or independently deployed services.

The exact REST endpoints, method signatures, and request/response schemas are defined at a more detailed design level.

## 4. Architectural Decisions and Constraints

### 4.1 Separation of Responsibilities

The backend follows a modular monolithic architecture organized according to Clean Architecture and DDD principles.

The restaurant operations components distinguish four main responsibilities:

- **HTTP API components:** expose stock, kitchen configuration, order management, and food preparation functionality through REST endpoints.
- **Application Services:** coordinate business operations and interactions between restaurant management capabilities.
- **Security & Request Validation:** enforces security policies and validates incoming HTTP requests.
- **Persistence Adapters:** provides access to restaurant operations data stored in MongoDB.

This separation prevents HTTP-specific and persistence-specific concerns from being embedded directly in application workflows.

### 4.2 Stock Management

The Stock Management Service is responsible for managing stock quantities and adjustments.

The Stock Management API exposes these operations to the Web Application through REST / JSON.

Persistent stock information is accessed through the Persistence Adapters.

The underlying stock concepts and consistency rules are defined in the Domain Model rather than in the component diagram.

### 4.3 Kitchen Configuration Management

The Kitchen Configuration Service manages kitchen layouts and configurations used in restaurant operations.

The Kitchen Configuration API exposes the corresponding management functionality.

The Kitchen Visualization component consumes the published active layout through WEB06. This configuration describes spatial placement. Preparation scheduling has a separate resource model for capacity and availability and remains planned.

### 4.4 Order Management

The Order Management Service manages orders, order items, and customized pizzas.

The Order Management API exposes order creation, consultation, and tracking operations through REST / JSON.

Order information is persisted through the Persistence Adapters and is made available to the Food Preparation Service when required.

The distinctions between orders, order items, and customized pizza configurations are defined in the Domain Model.

### 4.5 Food Preparation Coordination

The Food Preparation Service coordinates food preparation tasks and their progress.

It obtains order details from the Order Management Service. Kitchen configurations describe the 3D layout used by the kitchen viewer (WEB06), not the kitchen resources used for scheduling, so the preparation components do not depend on them.

The Food Preparation API exposes preparation-related operations to the Web Application.

This organization separates preparation coordination from order management responsibilities.

The component view focuses on the backend coordination of preparation activities. Planning and scheduling calculations are described separately in the Backend Planning & Optimization Component View.

### 4.6 Authentication, Authorization, and Request Validation

Security & Request Validation provides authentication, authorization, CSRF protection, and HTTP request validation mechanisms.

All four restaurant operations APIs are connected to this component in the diagram.

The backend remains responsible for enforcing access restrictions independently of frontend access controls.

HTTP request validation is separated from domain validation, which enforces business rules and invariants.

### 4.7 Persistence and Data Ownership

Persistence Adapters provide access to restaurant operations data stored in MongoDB.

The Stock Management Service, Kitchen Configuration Service, Order Management Service, and Food Preparation Service use these adapters for persistence operations.

The Backend API retains responsibility for persistent application data and domain consistency.

The Web Application does not communicate directly with MongoDB.

The use of Mongoose and repository adapters separates database-specific operations from API and application service responsibilities.

### 4.8 Dependency Management

The backend architecture applies dependency inversion and convention-based dependency injection (ADR-0023) to separate application responsibilities from infrastructure implementations.

The Persistence Adapters component represents the concrete persistence mechanisms used by restaurant operations services.

The diagram emphasizes the main runtime collaborations rather than explicitly displaying repository interfaces or dependency injection configuration.

The detailed persistence contracts and dependency assembly mechanisms are described in the corresponding architectural decisions.

### 4.9 Validation and Error Handling

The backend distinguishes HTTP request validation from domain validation.

Request validation checks incoming data at the API boundary, while domain validation enforces business rules associated with stock, kitchen configurations, orders, and food preparation.

The backend's centralized error-handling mechanism converts validation, application, and domain errors into consistent HTTP responses.

Although centralized error handling is not represented as a separate component in this diagram, it remains a cross-cutting architectural responsibility of the Backend API.

## 5. Related Documentation

- [Container View](03-container.md) — identifies the Backend API, Web Application, and Database and describes their interactions.
- [Kitchen Configuration](../../domain/kitchen-configuration.md) · [Product Catalogue and Stock](../../domain/core-domain-model.md#33-product-and-product-category) · [Food Preparation](../../domain/core-domain-model.md#317-pizza-work-item-and-preparation-activity)
- [Backend Planning & Optimization Component View](backend-planning-optimization-view.md) — describes planning and scheduling coordination and integration with the AI Planning Service.
- [ADR-0001: Backend Architecture](../adr/0001-layered-monolithic-backend.md) — documents the modular monolithic architecture and its layered organization.
- [ADR-0006: Centralized Error Handling](../adr/0006-centralized-error-handling.md) — defines the backend error-handling strategy.
- [ADR-0007: API and Domain Validation](../adr/0007-separate-api-and-domain-validation.md) — defines the separation between transport validation and domain rules.
- [ADR-0023: Convention-Based Dependency Injection Container](../adr/0023-convention-based-dependency-injection-container.md) — documents dependency assembly and inversion (supersedes ADR-0008).
