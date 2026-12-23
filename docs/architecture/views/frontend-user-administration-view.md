# Frontend User Administration — Component View

## 1. Purpose

The Frontend User Administration Component View describes the internal architectural organization of the LaPrizza Web Application components responsible for user administration, role assignments, and account activation invitations; handling of personal data requests is planned.

It refines the Container View by identifying the main frontend components involved in administrative functionality, their responsibilities, interfaces, and dependencies.

The view focuses on the separation between **user interface components, Angular application services, and navigation**, without prescribing individual classes, files, or implementation details.

The diagram represents logical architectural components within the Angular Single-Page Application (SPA).

## 2. Primary Presentation

The following C4 Component Diagram illustrates the user administration components within the Web Application and their interactions with the Backend API.

![LaPrizza Frontend User Administration Component Diagram](../diagrams/svg/frontend_user_administration_component.svg)

**PlantUML source:** [frontend_user_administration_component.puml](../diagrams/puml/frontend_user_administration_component.puml)

The diagram focuses on administrative user management functionality within the Web Application.

Customer-facing functionality, restaurant operations, and frontend security are documented in their respective component views.

## 3. Element Catalog

### 3.1 Components and Responsibilities

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Application Shell & Navigation** | Angular Router / Layouts | Provides navigation to user administration functionality. |
| **User Management UI** | Angular | Allows administrators to manage user accounts and roles, and activation invitations. |
| **User Management Service** | Angular Service | Handles user accounts, status, and role assignments. |
| **Invitation Management Service** | Angular Service | Lists, resends, and revokes activation invitations. |
| **Data Protection Requests UI** | Angular | Handles account-related personal data requests. *Planned.* |

The User Management UI presents administrative information; the two services communicate with the Backend API.

### 3.2 External Elements

The diagram identifies one external container that interacts with the Web Application.

| External Element | Technology | Interaction |
|---|---|---|
| **Backend API** | Node.js / Express | Provides user administration, role assignment, and activation invitation endpoints accessed through REST / JSON. |

The Backend API is external to the Web Application container but belongs to the overall LaPrizza Information System.

The Web Application communicates with the backend through Angular services rather than accessing persistent application data directly.

### 3.3 Relationships and Dependencies

The following table describes the relationships represented in the component diagram.

| Source | Destination | Relationship |
|---|---|---|
| Application Shell & Navigation | User Management UI | Provides navigation. |
| Application Shell & Navigation | Data Protection Requests UI | Provides navigation. *Planned.* |
| User Management UI | User Management Service | Manages users and roles. |
| User Management UI | Invitation Management Service | Manages invitations. |
| User Management Service | Backend API | Requests user administration operations through REST / JSON. |
| Invitation Management Service | Backend API | Requests invitation operations through REST / JSON. |

These relationships illustrate the logical dependencies between the components.

The User Management UI delegates administrative operations to the User Management Service rather than directly communicating with the backend.

The User Management Service and the Invitation Management Service are the integration points for user administration, role assignments, and activation invitations.

The diagram does not prescribe individual Angular components, service methods, HTTP endpoints, or implementation-level call sequences.

### 3.4 Provided and Required Interfaces

The following table summarizes the main interfaces exposed and consumed by the frontend components.

| Component | Provided Interface | Required Interface |
|---|---|---|
| **User Management UI** | User administration, role assignment, and activation invitation interface | User Management Service; Invitation Management Service |
| **User Management Service** | User and role operations | Backend API REST endpoints |
| **Invitation Management Service** | Invitation operations | Backend API REST endpoints |
| **Data Protection Requests UI** | Personal data request interface (planned) | Backend API REST endpoints |

These interfaces represent logical architectural responsibilities.

They do not necessarily correspond to individual TypeScript interfaces, Angular components, or service method signatures.

The exact implementation details are defined at a more detailed design level.

## 4. Architectural Decisions and Constraints

### 4.1 Component-Based Frontend Organization

The Web Application follows a component-based architecture implemented using Angular.

User administration functionality is separated into dedicated UI and application service responsibilities.

The main responsibilities are divided into:

- **Application Shell & Navigation:** provides access to administrative functionality through application navigation.
- **User Management UI:** presents administrative information and handles user interactions.
- **User Management Service and Invitation Management Service:** coordinate administrative operations and backend communication.

This separation promotes modularity and limits coupling between presentation logic, backend communication, and shared application functionality.

### 4.2 Separation Between UI Components and Angular Services

The frontend distinguishes user interface responsibilities from application data access.

The User Management UI delegates administrative operations to the User Management Service.

The service encapsulates communication with the Backend API through REST / JSON.

This organization prevents the UI component from being responsible for managing HTTP communication details.

It also allows administrative functionality to evolve without requiring changes to unrelated frontend components.

### 4.3 User Account Administration

The User Management UI provides functionality for managing user accounts.

The User Management Service coordinates the corresponding operations through the Backend API.

The frontend is responsible for presenting account information and collecting administrative input.

The backend remains responsible for validating account operations, enforcing business rules, and maintaining persistent user data.

The underlying user account concepts and their relationships are defined in the Domain Model.

### 4.4 Role Assignment and Access Management

The User Management UI allows administrators to assign and remove roles from user accounts.

The User Management Service coordinates role assignment operations and communicates with the Backend API.

Role assignments determine the permissions associated with user accounts and support the system's role-based access control mechanisms.

The frontend provides the administrative interface for these operations, while the backend remains responsible for validating role changes and enforcing authorization policies.

Frontend route protection and authentication state management are documented separately in the Frontend Security Component View.

### 4.5 Account Activation Invitations

The User Management UI provides functionality for managing account activation invitations.

The Invitation Management Service coordinates invitation-related operations through the Backend API.

This responsibility is distinct from the authentication interface used by users to access their accounts.

The frontend supports the administrative management of activation invitations, while the backend remains responsible for the associated validation, account state changes, and persistence.

### 4.6 Data Protection Operations

Handling account-related personal data requests (Table 1 of the Sprint 2 user stories) is planned: the navigation entry exists, but the page is not yet implemented.

### 4.7 Internationalization

All pages use Transloco for English and Portuguese (WEB02). Because it is used by every page, it is not drawn in this diagram; it is shown in the [Module Decomposition View](05-module-decomposition.md).

### 4.8 Backend Communication and Data Ownership

The User Management Service and the Invitation Management Service communicate with the Backend API through REST / JSON.

Administrative operations involving users, roles, and activation invitations are requested through these services.

The frontend does not access MongoDB directly.

Persistent application data, domain consistency, and authoritative business validation remain responsibilities of the Backend API.

This separation preserves the distinction between frontend presentation and backend business operations.

### 4.9 Authentication and Authorization

User administration functionality requires appropriate authentication and authorization.

The frontend's authentication state, route protection, and CSRF handling are documented in the Frontend Security Component View.

Frontend access controls support navigation and user experience but do not replace backend authorization.

The Backend API remains responsible for enforcing access restrictions on protected administrative operations.

## 5. Related Documentation

- [Container View](03-container.md) — identifies the Web Application and Backend API and describes their interactions.
- [Functional View](02-functional-view.md) — identifies user administration, role management, activation, and data protection capabilities.
- [Frontend Security Component View](frontend-security-view.md) — describes authentication state, route protection, and CSRF handling.
- [Frontend Customer Experience Component View](frontend-customer-experience-view.md) — describes customer-facing profile, catalogue, pizza customization, and order management functionality.
- [Backend Authentication & Customer Management Component View](backend-authentication-customer-management-view.md) — describes backend authentication, user administration, customer management, and security enforcement components.
