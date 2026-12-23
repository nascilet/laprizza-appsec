# Module Decomposition View

## 1. Purpose

The Module Decomposition View describes the static organization of the LaPrizza Information System into software modules and submodules.

It identifies the main architectural responsibilities assigned to each module and establishes the boundaries that guide implementation and source-code organization.

This view refines the [Container View](03-container.md) by decomposing the Web Application, Backend API, and AI Planning Service into their principal logical modules.

The decomposition represents the **target architecture of the LaPrizza Information System**. Some modules may be partially implemented or planned for subsequent development iterations.

## 2. Primary Presentation

![LaPrizza Module Decomposition Diagram](../diagrams/svg/module-decomposition.svg)

**Figure 1 — High-Level Module Decomposition of the LaPrizza Information System.**

PlantUML source: [module-decomposition.puml](../diagrams/puml/module-decomposition.puml).

Nested packages represent module containment and the hierarchical organization of architectural responsibilities.

The diagram does not express runtime communication or dependency direction. These relationships are addressed in the [Module Uses View](06-module-uses.md).

## 3. Element Catalog

### 3.1 Web Application

The Web Application is an Angular Single-Page Application organized according to a **component-based architecture with separation of concerns**, as established by ADR-0011.

The frontend follows a feature-oriented organization, grouping functional capabilities into dedicated modules while separating application-wide infrastructure, common layouts, and reusable UI components.

| Module | Responsibility |
|---|---|
| **Features** | Groups the main functional areas of the application, keeping feature-specific components and behavior together. |
| Home | Provides the public home page and catalogue entry point. |
| Authentication | Provides login, registration, password recovery, account activation, and access-denied pages. |
| Account | Provides the customer's own profile, dietary restrictions and consents. Order management is planned. |
| Management | Provides management and administration pages for users, roles, invitations, customers, products, pizzas, stock, catalogue, kitchen configurations, forecasts, supplier scenarios and materials planning. |
| Kitchen 3D Viewer | Renders the active kitchen configuration and its assembly line with Three.js. |
| Shared Resources | Lists and downloads the shared restaurant documents (SYS04). |
| Pizza Customization | Interactive pizza configuration with Three.js. *Planned.* |
| **Layout** | Defines the common visual structures used by different areas of the application. |
| Customer Layout | Provides the shared structure and navigation for customer-facing pages. |
| Management Layout | Provides the shared structure and navigation for management pages. |
| **Core** | Contains application-wide infrastructure and supporting services. |
| API | Encapsulates communication with the Backend API through HTTP/REST requests. |
| Authentication | Provides client-side authentication support and access-control functionality. |
| Internationalization | Provides multilingual interface support and language preference management. |
| User Feedback | Provides success and error messages and confirmation dialogs (WEB04). |
| Services | Contains supporting services with application-wide responsibilities. |
| **Shared** | Groups reusable presentation functionality that can be used across multiple features or layouts. |
| Reusable UI Components | Provides generic UI elements shared by different parts of the application when needed. |
| **Application Routing** | Defines application routes and associates them with layouts and feature pages. |

#### Feature-Oriented Organization

Each functional feature is responsible for its own interface and feature-specific behavior.

Features may contain pages, UI components, services, and presentation state according to their requirements. The architecture does not require every feature to have the same internal structure.

Simple presentation state can remain within UI components. Complex or shared presentation state may be extracted into dedicated services when justified.

This organization avoids imposing mandatory View, ViewModel, and Model layers on every feature.

#### Three.js Visualization

Three.js functionality is organized within the features that require it: the Kitchen 3D Viewer and, as planned, Pizza Customization.

The Kitchen Visualization feature separates spatial rules and the application use case from the Angular page, HTTP reader and Three.js adapter. The [Kitchen Visualization View](kitchen-visualization-view.md) details the dependency direction and interfaces.

The decomposition does not require a single global 3D Visualization module.

#### Core and Shared Responsibilities

The Core module provides application-wide technical capabilities, including API communication, authentication support, internationalization, user feedback, and supporting services.

The Shared module contains reusable UI components intended for use by multiple features or layouts.

Feature-specific functionality should remain within its corresponding feature unless reuse or application-wide responsibility justifies moving it elsewhere.

The frontend does not implement or replace the authoritative business rules maintained by the backend Domain module.

### 3.2 Backend API

The Backend API follows a modular monolithic architecture based on Clean Architecture principles and Domain-Driven Design.

| Module | Responsibility |
|---|---|
| **Presentation** | Handles HTTP requests and responses, REST controllers, request validation, authentication, authorization, and centralized error handling. |
| **Application** | Coordinates use cases and defines the ports they require: repositories, technical services (transactions, password hashing, identity provider, email, configuration), and the AI Planning Port. |
| **Domain** | Contains domain entities, value objects, aggregates, business rules, and invariants. |
| **Infrastructure** | Implements the Application ports: MongoDB repositories and transactions, bcrypt, the Google OpenID Connect provider, email, configuration, and the AI Planning HTTP adapter. |
| **Composition Root (main)** | Builds the dependency-injection container and the Express application; the only module that depends on all the others (ADR-0023). |

The modules are part of a single Backend API deployment.

The Domain module remains independent of Express, Mongoose, MongoDB, and SWI-Prolog.

The Application module defines the contracts required by its use cases. Infrastructure provides concrete implementations, bound to those contracts by the dependency-injection container of the composition root (`backend/src/main/`, ADR-0023).

The decomposition does not enumerate every application service, DTO, repository, or internal interface. These implementation details remain within their corresponding architectural modules.

The backend component views ([Authentication & Customer Management](backend-authentication-customer-management-view.md), [Product & Pizza Catalogue](backend-product-pizza-catalogue-view.md), [Restaurant Operations](backend-restaurant-operations-view.md), [Planning & Optimization](backend-planning-optimization-view.md)) detail the principal components and interfaces within these modules.

### 3.3 AI Planning Service

The AI Planning Service is a separate SWI-Prolog application for BOM, material requirements planning, and supplier selection.

| Module | Responsibility |
|---|---|
| **HTTP Interface** | Receives planning requests and returns results through HTTP/JSON. |
| **Planning Application** | Coordinates the BOM and requirements-planning use cases using an injected snapshot reader. |
| **Backend Data Client** | Implements the snapshot reader over AI06, authenticates with a service token and checks snapshot consistency. |
| **Planning Facts & Knowledge** | Represents the planning facts and contextual information required to evaluate planning problems. |
| **Planning Rules** | Evaluates BOM, stock requirements and supplier selection. |

The service retrieves the relevant business data from read-only Backend API endpoints for each calculation.

It does not access MongoDB directly and does not maintain a separate authoritative operational database.

The [AI Planning Service View](ai-planning-service-view.md) describes these components, dependency direction and the HTTP contract boundaries.

## 4. Module Organization and Architectural Constraints

### 4.1 Web Application

The frontend follows a component-based architecture organized by functional features, with separation between presentation responsibilities, supporting services, and backend communication.

The Features module groups functionality according to application capabilities rather than technical presentation layers.

UI components handle rendering, user interaction, and simple local presentation state.

Dedicated services may coordinate more complex or shared presentation behavior when necessary.

Backend communication is encapsulated in data access services, preventing UI components and Three.js renderers from directly managing HTTP communication.

The Layout module provides common interface structures for customer-facing and management pages.

Application Routing defines navigation paths and the association between routes, layouts, and feature pages.

The Core module contains application-wide infrastructure, while Shared provides reusable UI components when needed.

Three.js rendering and interaction functionality belongs to the corresponding functional features and remains independent of backend data access.

The backend remains authoritative for business rules, data validation, and authorization.

### 4.2 Backend API

The backend is organized into Presentation, Application, Domain, and Infrastructure modules.

Presentation delegates use-case execution to Application.

Application coordinates domain operations and depends on contracts for persistence and planning.

Domain encapsulates business behavior independently of technical implementation details.

Infrastructure implements the technical adapters required by Application.

The separation of these modules supports high cohesion, controlled dependencies, and testability while preserving a single backend deployment.

### 4.3 AI Planning Service

The HTTP Interface handles request and response representations. The Planning Application uses a snapshot reader to obtain normalized data, builds the knowledge base for the request, and calls the rules. The service reads backend-owned snapshots through the Backend Data Client. The composition root binds this HTTP implementation to the use cases.

### 4.4 Physical Source-Code Organization

The module hierarchy shown in the diagram provides a logical reference for organizing the application's source code.

Top-level directories separate the Web Application, Backend API, and AI Planning Service.

Within the frontend, the principal modules correspond to the `features`, `layout`, `core`, and `shared` directories.

Application Routing is represented as a logical responsibility implemented through Angular routing configuration, such as `app.routes.ts`. It does not require a dedicated directory.

Within the backend, the principal architectural modules correspond to Presentation, Application, Domain, and Infrastructure.

The decomposition is not intended to reproduce every directory or file in the repository.

Module names in the diagram are descriptive architectural labels, and physical directory names may follow the repository's naming conventions.

Some modules may contain functionality that is planned or only partially implemented. The presence of a module in the diagram does not imply that all its functionality is complete.

### 4.5 Scope of the Decomposition

This view describes the high-level decomposition of application source code.

It focuses on architecturally significant modules and their responsibilities rather than providing an exhaustive directory tree.

MongoDB is not represented as a software module because it is a separate persistence container. Its integration is assigned to the backend Infrastructure module.

The decomposition does not define module dependencies, runtime interactions, deployment topology, or detailed class structures.

These concerns are addressed by the corresponding architectural views.

## 5. Architectural Decisions

The decomposition follows the architectural decisions recorded in:

- [ADR-0001 — Layered Monolithic Backend](../adr/0001-layered-monolithic-backend.md)
- [ADR-0023 — Convention-Based Dependency Injection Container](../adr/0023-convention-based-dependency-injection-container.md) (supersedes ADR-0008)
- [ADR-0010 — Frontend SPA](../adr/0010-frontend-spa.md)
- [ADR-0011 — Component-Based Frontend Architecture with Separation of Concerns](../adr/0011-frontend-component-architecture.md)
- [ADR-0012 — Three.js Integration](../adr/0012-threejs-integration.md)
- [ADR-0013 — AI Planning Service](../adr/0013-ai-planning-service.md)

## 6. Related Documentation

- [System Context View](01-system-context.md)
- [Functional View](02-functional-view.md)
- [Container View](03-container.md)
- [Backend Authentication & Customer Management Component View](backend-authentication-customer-management-view.md)
- [Backend Product & Pizza Catalogue Component View](backend-product-pizza-catalogue-view.md)
- [Backend Restaurant Operations Component View](backend-restaurant-operations-view.md)
- [Backend Planning & Optimization Component View](backend-planning-optimization-view.md)
- [Module Uses View](06-module-uses.md)
