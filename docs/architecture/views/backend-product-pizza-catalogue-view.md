# Backend Product & Pizza Catalogue — Component View

## 1. Purpose

The Backend Product & Pizza Catalogue Component View describes the internal architectural organization of the LaPrizza Backend API components responsible for product management, catalogue consultation, and pizza configuration management.

It refines the Container View by identifying the components involved in managing products, categories, allergens, pizza sizes, pizza components, and predefined pizzas, as well as the services responsible for retrieving catalogue information.

The view follows the backend's **Clean Architecture** and **Domain-Driven Design (DDD)** principles, separating HTTP request handling, application workflows, security concerns, and persistence.

The diagram represents logical architectural components rather than individual classes, files, or implementation details.

## 2. Primary Presentation

The following C4 Component Diagram illustrates the product and pizza catalogue components within the Backend API and their interactions with the Web Application and MongoDB database.

![LaPrizza Backend Product & Pizza Catalogue Component Diagram](../diagrams/svg/backend_product_pizza_catalogue_component.svg)

**PlantUML source:** [backend_product_pizza_catalogue_component.puml](../diagrams/puml/backend_product_pizza_catalogue_component.puml)

The diagram focuses on product and pizza catalogue responsibilities within the Backend API.

Other backend capabilities, including authentication, customer management, restaurant operations, and planning, are documented in their respective component views.

## 3. Element Catalog

### 3.1 Components and Responsibilities

The product and pizza catalogue functionality is organized into the following logical components.

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Product Management API** | Express REST API | Exposes endpoints for managing products, product categories, and allergens. |
| **Catalogue API** | Express REST API | Exposes endpoints for consulting the product and pizza catalogue. |
| **Pizza Configuration API** | Express REST API | Exposes endpoints for managing pizza sizes, components, and predefined pizzas. |
| **Product Management Service** | Application Service | Manages products, categories, and allergen definitions. |
| **Catalogue Query Service** | Application Service | Retrieves product information and pizza configurations for catalogue consultation. |
| **Pizza Configuration Service** | Application Service | Manages pizza sizes, component types, and predefined pizza definitions. |
| **Security & Request Validation** | Express Middleware | Enforces authentication, authorization, CSRF protection, and HTTP request validation. |
| **Persistence Adapters** | Mongoose / Repositories | Provides access to persistent product and pizza configuration data. |

The API components receive HTTP requests and delegate application operations to the corresponding services.

The Product Management Service and Pizza Configuration Service manage their respective business information.

The Catalogue Query Service coordinates catalogue queries by obtaining information from these services, rather than duplicating product and pizza management responsibilities.

Security & Request Validation provides cross-cutting security and input validation mechanisms, while Persistence Adapters isolate database-specific operations.

### 3.2 External Elements

The diagram identifies two external containers that interact with the Backend API.

| External Element | Technology | Interaction |
|---|---|---|
| **Web Application** | Angular / Three.js | Sends product management, catalogue consultation, and pizza configuration requests through REST / JSON. |
| **Database** | MongoDB | Stores products, categories, allergens, pizza sizes, components, and predefined pizza configurations. |

These elements are external to the Backend API container but belong to the overall LaPrizza Information System.

The Web Application interacts with backend functionality exclusively through the exposed REST APIs and does not access MongoDB directly.

### 3.3 Relationships and Dependencies

The following table describes the relationships represented in the component diagram.

| Source | Destination | Relationship |
|---|---|---|
| Web Application | Product Management API | Requests product management operations through REST / JSON. |
| Web Application | Catalogue API | Requests product and pizza catalogue information through REST / JSON. |
| Web Application | Pizza Configuration API | Requests pizza configuration operations through REST / JSON. |
| Product Management API | Product Management Service | Invokes product management operations. |
| Catalogue API | Catalogue Query Service | Invokes catalogue query operations. |
| Pizza Configuration API | Pizza Configuration Service | Invokes pizza configuration operations. |
| Catalogue Query Service | Product Management Service | Obtains product information. |
| Catalogue Query Service | Pizza Configuration Service | Obtains pizza definitions and configurations. |
| Pizza Configuration Service | Product Management Service | Uses product definitions when managing pizza configurations. |
| Product Management API | Security & Request Validation | Applies security policies and request validation. |
| Catalogue API | Security & Request Validation | Applies request validation. |
| Pizza Configuration API | Security & Request Validation | Applies security policies and request validation. |
| Product Management Service | Persistence Adapters | Uses repositories to access product-related data. |
| Pizza Configuration Service | Persistence Adapters | Uses repositories to access pizza configuration data. |
| Persistence Adapters | Database | Reads and writes persistent data through MongoDB. |

These relationships illustrate the logical dependencies between the components.

The Catalogue Query Service obtains information through the Product Management Service and Pizza Configuration Service, promoting reuse of existing application capabilities.

The Pizza Configuration Service depends on product definitions managed by the Product Management Service.

The diagram does not prescribe individual HTTP endpoints, repository methods, or implementation-level call sequences.

### 3.4 Provided and Required Interfaces

The following table summarizes the main interfaces exposed and consumed by the components.

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Product Management API** | Product, category, and allergen management REST endpoints | Product Management Service; Security & Request Validation |
| **Catalogue API** | Product and pizza catalogue query REST endpoints | Catalogue Query Service; Security & Request Validation |
| **Pizza Configuration API** | Pizza sizes, components, and predefined pizza REST endpoints | Pizza Configuration Service; Security & Request Validation |
| **Product Management Service** | Product, category, and allergen management operations | Persistence Adapters |
| **Catalogue Query Service** | Catalogue consultation operations | Product Management Service; Pizza Configuration Service |
| **Pizza Configuration Service** | Pizza configuration management operations | Product Management Service; Persistence Adapters |
| **Security & Request Validation** | Authentication, authorization, CSRF protection, and request validation middleware | Authentication information, authorization policies, and validation rules |
| **Persistence Adapters** | Product and pizza configuration persistence operations | MongoDB persistence interface |

These interfaces describe logical architectural contracts and responsibilities.

They do not necessarily correspond to individual JavaScript interfaces, classes, or independently deployed services.

The exact REST endpoints, method signatures, and request/response schemas are defined at a more detailed design level.

## 4. Architectural Decisions and Constraints

### 4.1 Separation of Responsibilities

The backend follows a modular monolithic architecture organized according to Clean Architecture and DDD principles.

The product and pizza catalogue components distinguish four main responsibilities:

- **HTTP API components:** expose product management, catalogue consultation, and pizza configuration functionality through REST endpoints.
- **Application Services:** coordinate business operations and catalogue queries.
- **Security & Request Validation:** enforces security policies and validates incoming HTTP requests.
- **Persistence Adapters:** provides access to product and pizza configuration data stored in MongoDB.

This separation prevents HTTP-specific and persistence-specific concerns from being embedded directly in application workflows.

### 4.2 Product and Pizza Configuration Management

Product management and pizza configuration management are represented as distinct application responsibilities.

The **Product Management Service** manages products, product categories, and allergens.

The **Pizza Configuration Service** manages pizza sizes, component types, and predefined pizza configurations.

The Pizza Configuration Service uses product definitions maintained by the Product Management Service, ensuring that pizza configurations are based on the system's existing product information.

The underlying distinctions between products, pizza components, predefined pizzas, and their configurations are defined in the Domain Model.

### 4.3 Catalogue Query Separation

The Catalogue Query Service is responsible for retrieving product and pizza information for catalogue consultation.

Rather than directly managing products or pizza definitions, it obtains the necessary information through the Product Management Service and Pizza Configuration Service.

This separates catalogue consultation from business information management.

The Catalogue API exposes these query operations to the Web Application through REST / JSON.

### 4.4 Authentication, Authorization, and Request Validation

Security & Request Validation provides authentication, authorization, CSRF protection, and HTTP request validation mechanisms.

Product and pizza management operations are subject to the relevant security policies.

Catalogue consultation is represented separately and may expose publicly accessible information, while still applying appropriate request validation.

The Backend API remains responsible for enforcing authorization rules independently of frontend access controls.

HTTP request validation is separated from domain validation, which enforces business rules and invariants.

### 4.5 Persistence and Data Ownership

Persistence Adapters provide access to product and pizza configuration information stored in MongoDB.

The Product Management Service and Pizza Configuration Service use these adapters for persistence operations.

The Catalogue Query Service obtains information through the corresponding application services, as represented in the diagram.

The Backend API retains responsibility for persistent application data and domain consistency.

The Web Application does not communicate directly with MongoDB.

### 4.6 Dependency Management

The backend architecture applies dependency inversion and convention-based dependency injection (ADR-0023) to separate application responsibilities from infrastructure implementations.

The Persistence Adapters component represents the concrete persistence mechanisms used by the Product Management Service and Pizza Configuration Service.

The diagram emphasizes the main runtime collaborations rather than explicitly displaying repository interfaces or dependency injection configuration.

The detailed persistence contracts and dependency assembly mechanisms are described in the corresponding architectural decisions.

### 4.7 Validation and Error Handling

The backend distinguishes HTTP request validation from domain validation.

Request validation checks incoming data at the API boundary, while domain validation enforces business rules associated with products, allergens, and pizza configurations.

The backend's centralized error-handling mechanism converts validation, application, and domain errors into consistent HTTP responses.

Although centralized error handling is not represented as a separate component in this diagram, it remains a cross-cutting architectural responsibility of the Backend API.

## 5. Related Documentation

- [Container View](03-container.md) — identifies the Backend API, Web Application, and Database and describes their interactions.
- [Product Catalogue and Stock Domain Model](../../domain/core-domain-model.md#33-product-and-product-category)
- [ADR-0001: Backend Architecture](../adr/0001-layered-monolithic-backend.md) — documents the modular monolithic architecture and its layered organization.
- [ADR-0006: Centralized Error Handling](../adr/0006-centralized-error-handling.md) — defines the backend error-handling strategy.
- [ADR-0007: API and Domain Validation](../adr/0007-separate-api-and-domain-validation.md) — defines the separation between transport validation and domain rules.
- [ADR-0023: Convention-Based Dependency Injection Container](../adr/0023-convention-based-dependency-injection-container.md) — documents dependency assembly and inversion (supersedes ADR-0008).
