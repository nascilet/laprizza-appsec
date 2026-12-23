# LaPrizza — Software Architecture Document

## 1. Introduction

### 1.1 Purpose

This Software Architecture Document (SAD) describes the architecture of the LaPrizza Information System.

It establishes the architectural context, significant requirements, guiding principles, and relationships between the system's main elements. Its purpose is to provide a common understanding of how the system is structured, how its parts collaborate, and how architectural decisions support the required functionality.

The SAD serves as the central reference for the architecture documentation. Architectural views provide more detailed representations of specific concerns, while Architecture Decision Records (ADRs) document the rationale, alternatives, and consequences of significant decisions.

### 1.2 Scope

The document covers the LaPrizza Information System as a whole, including:

- Customer-facing functionality and restaurant management operations.
- Product catalogue, pizza configuration, stock, and order management.
- Interactive 3D visualization of pizzas and kitchen-related activities.
- Kitchen configuration management.
- Backend business workflows and domain logic.
- Persistent storage and data access.
- Consumption forecasting, supplier scenarios, and AI-assisted operational planning.
- Local and external authentication, account management, authorization, and secure sessions.
- Validation, error handling, and testing concerns.
- Physical deployment, containerization, continuous integration, and release management.

The architecture represents the intended system design rather than only the functionality implemented at a particular development milestone.

Implementation progress and detailed requirements coverage are maintained separately.

---

## 2. Architecture Background

### 2.1 Problem Background

#### 2.1.1 System Overview

LaPrizza is an information system intended to support the business and operational processes of a pizza restaurant.

The system provides functionality for customers and restaurant personnel, covering product catalogue consultation, pizza customization, customer management, order processing, stock control, food preparation, kitchen configuration, and operational planning.

The system distinguishes five principal actors:

- **Guest:** accesses publicly available functionality without an authenticated account.
- **Customer:** manages personal information, configures pizzas, and interacts with customer ordering functionality.
- **Restaurant Staff:** performs operational tasks associated with restaurant activities.
- **LaPrizza Manager:** manages restaurant resources, business information, and operational planning.
- **Administrator:** manages users, permissions, and administrative functionality.

Each actor interacts with the system according to their responsibilities and authorized operations.

The [System Context View](views/01-system-context.md) establishes the boundary of the LaPrizza Information System and identifies its external actors and interactions.

In addition to conventional restaurant management functionality, LaPrizza includes interactive 3D visualization and AI-assisted planning. These capabilities introduce different technological concerns that must operate as parts of a coherent system.

The architecture must therefore establish clear responsibilities between the user interface, business logic, persistent data, and specialized services. It must also provide communication mechanisms that allow these elements to collaborate without creating unnecessary dependencies.

#### 2.1.2 Goals and Context

The principal architectural goals are to:

- Support the business capabilities required by the LaPrizza system.
- Preserve consistency of business rules and domain information.
- Separate business logic from user-interface, transport, and persistence concerns.
- Establish clear responsibilities and interfaces between architectural elements.
- Support independent development and testing of different functional areas.
- Enable integration between the Web Application, Backend API, 3D visualization, and AI Planning Service.
- Enforce authentication and authorization at trusted system boundaries.
- Support reproducible deployment and controlled application releases.
- Minimize unnecessary coupling and facilitate future changes.
- Keep architectural complexity proportional to the project's scope.

These goals influence the organization of the system and the boundaries established between its components.

The architecture must also accommodate the project's technological constraints, development schedule, and integration requirements.

#### 2.1.3 Significant Driving Requirements

The following requirements have a significant influence on the architectural design.

**Functional requirements**

- Local and external authentication, account management, and role-based authorization.
- Customer and restaurant management.
- Product catalogue, categories, allergens, pizza sizes, and components.
- Predefined and personalized pizza configuration.
- Customer order processing.
- Stock management and product availability.
- Food preparation and kitchen resource management.
- Persistent kitchen configurations supporting 3D visualization.
- Consumption forecasting and supplier scenario management.
- Operational planning and scheduling.
- Interactive 3D visualization and AI-assisted functionality.

**Quality requirements**

| Quality Attribute | Architectural Implication |
|---|---|
| **Maintainability** | Responsibilities should be separated so that changes remain localized. |
| **Modifiability** | New capabilities should be introduced without extensive restructuring. |
| **Testability** | Business logic and integration boundaries should be verifiable at different testing levels. |
| **Consistency** | Business invariants must be preserved independently of the interface initiating an operation. |
| **Security** | Protected operations must enforce authentication, authorization, and session security. |
| **Interoperability** | System elements must communicate through explicit interfaces and contracts. |
| **Understandability** | Architectural responsibilities and dependencies should be clearly documented. |
| **Deployability** | Application releases should be reproducible, validated, and manageable. |

**Technological and project constraints**

The project uses several technologies with different responsibilities.

The backend is developed using Node.js and Express, with MongoDB providing persistent storage through Mongoose. The frontend is an Angular Single-Page Application, with Three.js supporting interactive visualization. AI-assisted planning is provided through SWI-Prolog.

The system also uses Docker for containerization and GitHub Actions for continuous integration and release-related automation.

These technologies must be integrated while preserving the separation between application behavior, domain rules, and technical implementations.

The selection of Node.js and Express is documented in [ADR-0002 — Backend Technology](adr/0002-backend-technology.md), while the persistence approach is described in [ADR-0003 — Persistence](adr/0003-persistence.md).

### 2.2 Solution Background

#### 2.2.1 Architectural Approach

The LaPrizza Information System is organized into four principal application elements: the Web Application, Backend API, MongoDB database, and AI Planning Service.

Each element has a distinct responsibility and communicates with the others through defined boundaries. Their overall organization and interactions are illustrated in the [Container View](views/03-container.md).

**Web Application**

The Web Application provides the user-facing functionality of the system.

It is implemented as an Angular Single-Page Application, allowing client-side navigation and user interactions to be coordinated within a common application.

Its internal organization follows a component-based architecture with separation of concerns, organized around functional features.

UI components handle rendering, user interaction, and simple local presentation state. More complex or shared presentation state may be coordinated through dedicated services when justified by the requirements of a feature.

Data access services encapsulate communication with the Backend API, keeping HTTP operations separate from visual rendering and interaction responsibilities.

Three.js renders the active kitchen configuration and assembly line inside the SPA. The kitchen visualization feature coordinates layout retrieval and scene creation through ports. The HTTP adapter reads the backend's layout, pure spatial rules calculate assembly-line positions, and the Three.js adapter manages the scene and graphic resources. See the [Kitchen Visualization View](views/kitchen-visualization-view.md) for its internal dependencies. Customer pizza customization is planned for a later increment.

This organization avoids imposing mandatory View, ViewModel, and Model layers on every frontend feature.

The SPA approach is documented in [ADR-0010 — Frontend SPA](adr/0010-frontend-spa.md), the component-based architecture in [ADR-0011 — Component-Based Frontend Architecture with Separation of Concerns](adr/0011-frontend-component-architecture.md), and Three.js integration in [ADR-0012 — Three.js Integration](adr/0012-threejs-integration.md).

**Backend API**

The Backend API is responsible for coordinating application workflows, enforcing business rules, managing access to persistent data, and integrating with external technical services.

It adopts a modular monolithic architecture informed by Clean Architecture and Domain-Driven Design principles.

The backend is logically organized into four layers:

- **Presentation:** handles HTTP requests, authentication, authorization, request validation, and error responses.
- **Application:** coordinates use cases and defines the contracts required by application workflows.
- **Domain:** represents business concepts and enforces business rules and invariants.
- **Infrastructure:** implements persistence and external service integrations.

The backend also groups responsibilities into functional modules, allowing related business capabilities to evolve together while sharing a single application deployment.

This organization separates core business behavior from technical mechanisms such as Express, Mongoose, and external communication protocols.

The modular monolithic approach is documented in [ADR-0001 — Layered Monolithic Backend](adr/0001-layered-monolithic-backend.md).

**Persistence and External Integration**

MongoDB stores persistent application data, but database access is managed by the Backend API rather than exposed directly to other system elements.

Application services interact with persistence through repository contracts, while Infrastructure provides the corresponding implementations.

The same principle applies to the AI Planning Service. The Application layer defines the required planning capability, and Infrastructure implements communication with the separate SWI-Prolog service.

This allows the backend to coordinate business operations without depending directly on the internal implementation of the planning algorithms.

The backend sends an execution or calculation reference and parameters through HTTP/JSON (AI05). The planning service uses that reference to retrieve consistent, read-only data from the backend (AI06). Inside SWI-Prolog, the HTTP adapters call the BOM and requirements-planning use cases, which receive the snapshot reader as a predicate and apply the domain rules to the request's knowledge base. The Backend API retains access to MongoDB and owns persisted runs and inputs.

Pizza scheduling (AI07) follows the same pull model with a single immutable planning input snapshot captured by the backend. The snapshot, the scheduling request and the proposed schedule are described by the shared versioned contract `laprizza.preparation-planning/v1`, kept in [docs/contracts](../contracts/) and consumed by the backend, the planning service, the SPA and the kitchen viewer; see [ADR-0025 — Preparation Planning Contract v1 and Immutable Planning Inputs](adr/0025-preparation-planning-contract.md).

The integration decision is recorded in [ADR-0013 — AI Planning Service](adr/0013-ai-planning-service.md). The [AI Planning Service View](views/ai-planning-service-view.md) details its internal dependencies and request flow.

**Authentication and Session Management**

LaPrizza supports local authentication and external authentication through Google OpenID Connect (OIDC).

External authentication follows a backend-mediated approach. The Angular application initiates the sign-in process, while the Backend API coordinates the OAuth 2.0 Authorization Code Flow with PKCE and communicates with the external identity provider.

After validating the external identity, the backend resolves or associates the corresponding internal account. External identity verification does not replace the application's own user and role management.

Both local and external authentication use the same application session model. Sessions are established using short-lived JWTs stored in Secure, HttpOnly cookies, with backend revocation and CSRF protection for applicable requests.

This approach keeps external provider tokens outside the frontend application and centralizes authentication, session management, and authorization responsibilities in the backend.

The relevant decisions are documented in [ADR-0005 — JWT Authentication and RBAC](adr/0005-jwt-authentication-rbac.md), [ADR-0015 — External Identity Provider Integration](adr/0015-external-identity-provider-integration.md), and [ADR-0016 — Secure Session Management](adr/0016-secure-session-management.md).

**Communication Between Elements**

Communication between the Web Application and Backend API uses REST interfaces exchanging JSON representations.

The Backend API also communicates with the AI Planning Service through HTTP/JSON, using a dedicated infrastructure adapter.

External authentication introduces an additional integration boundary between the backend and Google, using OpenID Connect.

These boundaries make the responsibilities of each system element explicit and prevent client-side or planning-specific components from directly accessing backend persistence.

The communication approach is documented in [ADR-0004 — API Communication](adr/0004-api-communication.md).

**Physical Deployment**

LaPrizza uses containerized deployment to provide a consistent runtime environment for its principal application services.

The system is deployed on the DEI virtual server the application server using Docker Compose. The deployment includes:

- **Proxy container:** the only published service; Nginx applies the network allowlist, forwards backend API requests and balances the SPA over the frontend replicas ([ADR-0031](adr/0031-replicated-spa-behind-entry-proxy.md)).
- **Frontend containers (two replicas):** Nginx serves the compiled Angular application.
- **Backend container:** runs the Node.js / Express application and coordinates business workflows.
- **Planning container:** runs the SWI-Prolog service independently of the backend runtime.
- **Database container:** runs MongoDB, using persistent storage to preserve application data.

The Angular application executes in the user's browser after its static assets are served by Nginx.

Docker networking supports communication between containers while allowing the deployment to control which services are externally accessible.

This physical separation reflects the logical container architecture without requiring the business backend to be divided into microservices.

The deployment topology is described in the [Physical View](views/physical-view.md).

**Continuous Integration and Deployment**

The project uses a monorepo to maintain the application elements and their supporting configuration within a common repository.

GitHub Actions automates validation and container image publication. Application images are distributed through GitHub Container Registry.

Deployment is triggered by the GitHub Actions CD workflow: a self-hosted runner on a separate server requests the deployment through a restricted SSH interface, and the production server retrieves the required container images and applies the release using Docker Compose, with health checks and automatic rollback.

This separates image production from runtime deployment and supports controlled updates, validation, and rollback.

The corresponding decisions are recorded in ADR-0018, ADR-0019, ADR-0020, ADR-0021, and ADR-0022 (which supersedes the deployment trigger of ADR-0021).

#### 2.2.2 Requirements Coverage

The architecture distributes the principal system capabilities according to their responsibilities.

The Web Application supports customer and restaurant interactions, including the presentation of information, user input, navigation, and interactive visualization.

The Backend API coordinates the corresponding business operations, validates domain rules, enforces access control, and manages persistent information.

Kitchen configurations, consumption forecasts, and supplier scenarios are managed through backend-supported workflows, allowing the frontend and planning functionality to use consistent application data.

The AI Planning Service provides specialized planning computations, while the backend remains responsible for coordinating their use within application workflows and controlling changes to persistent operational data.

Authentication and authorization are centralized in the backend, ensuring that different frontend features follow the same security model.

The deployment infrastructure supports the execution and controlled release of the system's application elements.

This separation allows different functional areas to share authoritative business logic without duplicating it across the frontend and specialized services.

The [Functional View](views/02-functional-view.md) identifies the principal system capabilities, while the [Module Decomposition View](views/05-module-decomposition.md) describes the organization of software responsibilities. The [Context Map](../domain/context-map.md) records domain ownership and the contracts between models.

Architectural coverage does not imply that every capability has already been implemented.

| Sprint 2 requirement | Architecture and domain evidence | Representative verification |
|---|---|---|
| WEB06 and VIS01–VIS07 | [Kitchen Visualization View](views/kitchen-visualization-view.md), [kitchen configuration model](../domain/kitchen-configuration.md), [WEB06 contract](../user-stories/WEB/WEB06/README.md) | [Configuration lifecycle](../../backend/test/KitchenConfiguration/KitchenConfigurationIdentity.integration.test.js), [viewer](../../frontend/src/app/features/kitchen/pages/kitchen-viewer/kitchen-viewer.spec.ts), and [assembly line](../../frontend/src/app/features/kitchen/rendering/assembly-line/assembly-line.spec.ts) tests |
| WEB07 and AI01–AI02 | [Backend Planning View](views/backend-planning-optimization-view.md), [planning model](../domain/planning-management.md), [forecast execution sequence](../user-stories/WEB/WEB07/diagrams/puml/sequence-diagram-execution.puml) | [BOM rules](../../planning-service/test/hierarchical_bom_test.pl) and [requirements and supplier selection](../../planning-service/test/hierarchical_integrated_planning_test.pl) tests |
| AI05 and AI06 | [AI Planning Service View](views/ai-planning-service-view.md), [AI04 report](../user-stories/AI/AI04/report.md), [backend OpenAPI](../../backend/openapi.yaml) | [AI06 error and snapshot cases](../../planning-service/test/pull_errors_http_test.pl) and [backend data pull tests](../../backend/test/planning.pull.test.js) |

---

## 3. Architectural Principles and Guidelines

The following principles guide the organization and evolution of the LaPrizza architecture.

### 3.1 Separation of Concerns

Each architectural element should have a clearly defined responsibility.

User-interface rendering, presentation-state coordination, application workflows, business rules, and technical integrations should remain separated. This reduces the impact of changes and makes the responsibilities of individual components easier to understand.

The same principle applies to specialized functionality: Three.js handles visualization, while SWI-Prolog handles planning computations.

The backend also separates authentication and authorization concerns from business workflows, allowing access control to be enforced consistently across protected operations.

This separation is reflected in the [Module Decomposition View](views/05-module-decomposition.md), which identifies the responsibilities of the principal software modules.

### 3.2 Dependency Inversion

Core business behavior should not depend directly on frameworks, databases, or external service implementations.

The Application layer defines contracts for the technical capabilities it requires, while Infrastructure provides their implementations.

For example, application workflows use repository contracts rather than depending directly on Mongoose. Planning operations similarly depend on an application-defined interface instead of the internal implementation of the SWI-Prolog service.

Dependencies are assembled at a single composition root, allowing implementations to be replaced or substituted during testing without changing application workflows.

Dependencies are injected by a convention-based container (Awilix) configured in the backend composition root (`backend/src/main/`), as documented in [ADR-0023 — Convention-Based Dependency Injection Container](adr/0023-convention-based-dependency-injection-container.md), which supersedes [ADR-0008 — Manual Dependency Injection](adr/0008-manual-dependency-injection.md). The resulting dependency relationships are illustrated in the [Module Uses View](views/06-module-uses.md).

The specialized modules apply the same principle at their boundaries. The IARTI use cases receive a snapshot reader predicate. The SGRAI opening use case receives a layout source and a scene factory. Tests can substitute these dependencies and execute the use cases in isolation.

The identity of every domain concept is chosen by the domain (business codes such as `GLUTEN` or `MEDIUM`, customer numbers such as `CUS-000001`, or opaque identifiers generated by the application), never generated by MongoDB; see [ADR-0024 — Domain Identities](adr/0024-domain-identities.md).

Operational writes that span several aggregates, such as submitting an order (order, delivery marker and queued pizzas), run in one MongoDB transaction; uniqueness is enforced by indexes, submissions are idempotent and each collection has a single owning module; see [ADR-0026 — Operational Write Consistency, Idempotency and Single-Writer Modules](adr/0026-operational-write-consistency.md). Guests order without an account using an order-specific access token ([ADR-0028](adr/0028-order-access-for-guests-and-customers.md)), and stock is only withdrawn by the explicit confirmation of actual orders ([ADR-0030](adr/0030-stock-consumption-transition.md)).

Planning reference data is versioned: kitchen configurations keep immutable revisions that include their operational resources, resource availability is recorded separately as append-only changes, and assembly and cooking timing rules are versioned with one active version; see [ADR-0027 — Versioned Planning Reference Data](adr/0027-versioned-planning-reference-data.md).

### 3.3 Domain Consistency

Business rules must remain valid regardless of how an operation is initiated.

The Domain layer is responsible for enforcing invariants related to business concepts such as product configuration, stock, orders, and other domain operations.

API-level validation checks whether incoming requests have the expected structure and format, but it does not replace domain validation.

For example, a request may be structurally valid while still attempting an operation that violates a business rule. Such an operation must be rejected by the domain logic rather than relying only on frontend checks.

This distinction prevents business correctness from depending on a particular client or transport mechanism.

The separation between these validation responsibilities is documented in [ADR-0007 — Separate API and Domain Validation](adr/0007-separate-api-and-domain-validation.md).

### 3.4 Low Coupling and High Cohesion

Components should group closely related responsibilities while minimizing unnecessary dependencies on other components.

The backend's layered organization and the frontend's feature-oriented, component-based architecture support this principle by separating responsibilities that evolve for different reasons.

Frontend features may manage simple local presentation state or use dedicated services for more complex coordination when justified.

The architecture avoids direct dependencies between frontend visualization components and backend infrastructure.

Likewise, the AI Planning Service remains independent of the database implementation, communicating with the backend through a defined interface.

The intended dependency relationships are described in the [Module Uses View](views/06-module-uses.md), while the internal responsibilities of the frontend and backend are detailed in their respective component views.

### 3.5 Explicit Interfaces and Ownership

Communication between architectural elements should occur through defined interfaces with identifiable ownership.

The Backend API owns the REST interfaces consumed by the Web Application. The Application layer owns repository and planning contracts, while Infrastructure implements the corresponding technical integrations.

The backend also owns the integration with Google OIDC, including external identity validation and internal account resolution.

This distinction makes it clear which element defines an expected behavior and which element provides its implementation.

Interfaces should expose the capabilities required by their consumers without unnecessarily revealing implementation details.

The component views describe these internal responsibilities, while the [Container View](views/03-container.md) describes communication between the main system elements.

### 3.6 Security at System Boundaries

Authentication and authorization must be enforced at trusted system boundaries.

LaPrizza supports local authentication and external authentication through Google OIDC. External authentication follows a backend-mediated approach, where the frontend initiates the process and the backend coordinates communication with the identity provider.

The backend validates external identities and associates them with internal accounts. Account association relies on the provider's issuer and subject identifiers rather than email alone.

Both authentication methods establish application sessions using short-lived JWTs stored in Secure, HttpOnly cookies.

Session validation, revocation, and CSRF protection are managed at the backend boundary.

The frontend may manage authentication state and restrict navigation, but it cannot be responsible for enforcing access to protected backend operations.

The Backend API validates the application session and applies role-based authorization before allowing protected operations to proceed.

This ensures that access control does not depend on the behavior of a particular client or external identity provider.

The selected approach is documented in [ADR-0005 — JWT Authentication and RBAC](adr/0005-jwt-authentication-rbac.md), [ADR-0015 — External Identity Provider Integration](adr/0015-external-identity-provider-integration.md), and [ADR-0016 — Secure Session Management](adr/0016-secure-session-management.md).

### 3.7 Testability and Controlled Complexity

The architecture should allow components to be tested at the level appropriate to their responsibilities.

Domain rules should be verifiable independently of HTTP and database infrastructure. Application workflows should be testable with controlled dependencies, while integration tests verify interactions with external mechanisms.

Automated CI workflows complement these testing levels by validating changes before application images are published.

The system should also avoid introducing architectural complexity without a corresponding requirement. This is one reason the main backend remains a modular monolith rather than being divided into multiple business microservices.

The AI Planning Service remains separate because it uses a specialized execution environment and provides a distinct computational responsibility.

The testing approach is documented in [ADR-0009 — Multi-Level Backend Testing](adr/0009-multi-level-backend-testing.md), while the modular monolithic decision is explained in [ADR-0001 — Layered Monolithic Backend](adr/0001-layered-monolithic-backend.md).

---

## 4. Key Architectural Scenarios

The following scenarios illustrate how the architectural principles apply to representative system operations.

They focus on collaboration between architectural elements rather than providing detailed functional specifications.

### 4.1 Authentication and Authorization

**Scenario:** A restaurant manager attempts to perform a protected management operation through the Web Application.

The frontend sends the request to the Backend API, which validates the application session and verifies whether the user has the required permissions.

Only authorized requests proceed to the corresponding application workflow.

This illustrates the separation between client-side interaction and backend security enforcement. The frontend can adapt its interface according to authentication state, but authorization decisions remain under backend control.

**Related documentation:** [ADR-0005 — JWT Authentication and RBAC](adr/0005-jwt-authentication-rbac.md) and [Frontend Security Component View](views/frontend-security-view.md).

### 4.2 Creating or Updating a Product

**Scenario:** An authorized user submits information to create or update a product.

The Presentation layer receives and validates the request. The Application layer coordinates the operation, while the Domain layer enforces the relevant business invariants.

When persistent information must be accessed or modified, the application uses repository contracts implemented by Infrastructure.

This scenario demonstrates how a business operation crosses architectural layers while preserving their distinct responsibilities.

**Related documentation:** [Backend Product & Pizza Catalogue Component View](views/backend-product-pizza-catalogue-view.md).

### 4.3 Handling Invalid Business Operations

**Scenario:** A request attempts an operation that violates a business invariant.

The Domain layer rejects the invalid operation independently of the transport mechanism used to initiate it.

The failure is propagated to the API boundary, where centralized error handling translates it into an appropriate HTTP response.

This approach separates the meaning of a business failure from its representation to an API consumer, supporting consistent error behavior across endpoints.

**Related documentation:** [ADR-0006 — Centralized Error Handling](adr/0006-centralized-error-handling.md) and [ADR-0007 — Separate API and Domain Validation](adr/0007-separate-api-and-domain-validation.md).

### 4.4 Configuring and Ordering a Personalized Pizza

**Scenario:** A customer selects a pizza size and components, reviews the resulting configuration, and includes it in an order.

Angular feature components coordinate the customization interface and manage the relevant user interactions.

Simple presentation state may remain within these components, while dedicated services may coordinate more complex or shared state when required.

The Three.js visualization reflects the selected configuration without directly handling backend communication.

Data access services provide the communication boundary with the Backend API, which remains responsible for validating business rules and coordinating order operations.

This separation allows the visual experience to evolve without transferring authoritative business rules to the frontend.

It also allows the same domain behavior to support different user interfaces.

**Related documentation:** [Frontend Customer Experience Component View](views/frontend-customer-experience-view.md) and [ADR-0012 — Three.js Integration](adr/0012-threejs-integration.md).

### 4.5 Verifying Backend Behavior

**Scenario:** A developer modifies a business rule or replaces a persistence implementation.

Domain and application tests verify the relevant behavior without requiring every test to execute the complete system.

API and integration tests verify that requests, responses, and infrastructure interactions continue to behave as expected.

This scenario illustrates how explicit boundaries and dependency contracts support controlled changes and regression testing.

**Related documentation:** [ADR-0009 — Multi-Level Backend Testing](adr/0009-multi-level-backend-testing.md).

### 4.6 Interactive 3D Visualization

**Scenario:** A Manager or Staff member opens the Kitchen Viewer and explores the active layout.

The Angular page invokes the visualization use case. The layout source reads the active configuration through the Backend API. An absent configuration produces role-appropriate guidance. Other load failures use the API feedback rules.

The scene adapter builds the Three.js scene from the layout and calculates assembly-line positions with the spatial rules. The scene handles graphics resources, lighting and camera interaction. The viewer reports failed scene initialization and required asset loading separately.

**Related documentation:** [Kitchen Visualization View](views/kitchen-visualization-view.md), [Kitchen Configuration Model](../domain/kitchen-configuration.md), and [ADR-0012](adr/0012-threejs-integration.md).

### 4.7 AI-Assisted Operational Planning

**Scenario:** A restaurant operation requires a planning result based on relevant operational information, such as product composition, stock availability, consumption forecasts, or supplier offers.

For a stored forecast execution or BOM calculation, the backend first captures a run-specific input set and saves the run. The AI05 adapter sends the run reference and execution parameters. Prolog makes six authenticated AI06 requests and checks that every dataset has the same `snapshotId`. It builds the request-local knowledge base, applies BOM or requirements-planning rules, and returns the outcome. The backend associates results or errors with the stored run. The demo path uses its own identified scenario.

The backend owns stock and suppliers. A separate confirmation can deduct stock for an eligible operational BOM calculation. Forecast execution yields material requirements and purchase proposals, which stay in the result.

**Related documentation:** [AI Planning Service View](views/ai-planning-service-view.md), [Backend Planning & Optimization Component View](views/backend-planning-optimization-view.md), and [Context Map](../domain/context-map.md).

### 4.8 External Identity Provider Authentication

**Scenario:** A user chooses to authenticate using Google.

The Angular Authentication UI initiates the external sign-in process through the Backend API.

The backend coordinates the OIDC authorization flow with Google, including the authorization code exchange and external identity validation.

After successful verification, the backend resolves or associates the external identity with an internal LaPrizza account and establishes the application session.

The frontend then operates using the application's authentication state, without directly handling Google-issued tokens.

This scenario demonstrates how external authentication can be integrated while preserving internal account ownership, role-based authorization, and centralized session management.

**Related documentation:** [ADR-0015 — External Identity Provider Integration](adr/0015-external-identity-provider-integration.md), [ADR-0016 — Secure Session Management](adr/0016-secure-session-management.md), and [Backend Authentication & Customer Management Component View](views/backend-authentication-customer-management-view.md).

### 4.9 Kitchen Configuration Management

**Scenario:** An authorized restaurant user creates or modifies a kitchen configuration.

Angular components provide the configuration interface and coordinate user interactions, while Three.js supports the interactive visual representation of the kitchen.

The frontend communicates the configuration changes to the Backend API through its data access services.

The backend validates the requested operation, applies the relevant business rules, and manages persistence through repository contracts.

The Manager activates a valid configuration through the backend. When opened, the viewer independently requests that active configuration and constructs its read-only spatial projection.

This scenario demonstrates the separation between interactive visualization, authoritative business validation, and persistent configuration management.

**Related documentation:** [Frontend Restaurant Operations Component View](views/frontend-restaurant-operations-view.md) and [Backend Restaurant Operations Component View](views/backend-restaurant-operations-view.md).

### 4.10 Automated Deployment and Release Management

**Scenario:** A new validated application version is ready for deployment.

GitHub Actions executes the configured validation and image-building workflows. The resulting container images are published to GitHub Container Registry.

The deployment mechanism on the DEI server retrieves the required images and applies the release through Docker Compose.

Nginx serves the Angular application and forwards API requests, while the backend, planning service, and database execute in their respective containers.

Deployment validation checks whether the updated services are operating as expected, and the release process supports rollback when necessary.

This scenario illustrates how containerization, automated validation, and controlled deployment through a restricted runner provide a mechanism for updating the application without changing its logical architecture.

**Related documentation:** [Physical View](views/physical-view.md), ADR-0018, ADR-0020, ADR-0021, and ADR-0022.
