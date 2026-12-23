# Frontend Customer Experience — Component View

## 1. Purpose

The Frontend Customer Experience Component View describes the internal architectural organization of the LaPrizza Web Application components responsible for customer-facing functionality, including user profile management, product catalogue consultation, pizza customization, and order management.

It refines the Container View by identifying the main frontend components, their responsibilities, interfaces, and dependencies.

The view focuses on the separation between **user interface components, Angular application services, three-dimensional visualization, and shared application functionality**, without prescribing individual classes, files, or implementation details.

The diagram represents logical architectural components within the Angular Single-Page Application (SPA).

## 2. Primary Presentation

The following C4 Component Diagram illustrates the customer experience components within the Web Application and their interactions with the Backend API.

![LaPrizza Frontend Customer Experience Component Diagram](../diagrams/svg/frontend_customer_experience_component.svg)

**PlantUML source:** [frontend_customer_experience_component.puml](../diagrams/puml/frontend_customer_experience_component.puml)

The diagram focuses on customer-facing capabilities within the Web Application.

Authentication, user administration, restaurant operations, and frontend security are documented in their respective component views.

**Implementation status (Sprint 2):** the profile and catalogue pages are implemented; pizza customization, the 3D pizza viewer, orders, and the privacy and consents page are planned and marked *Planned* in the diagram.

## 3. Element Catalog

### 3.1 Components and Responsibilities

The customer experience functionality is organized into the following logical components.

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Application Shell & Navigation** | Angular Router / Layouts | Provides application layouts and navigation between customer-facing interfaces. |
| **User Profile UI** | Angular | Allows customers to view and update personal information and dietary restrictions. |
| **Product Catalogue UI** | Angular | Displays products, prices, allergens, and catalogue information. |
| **Pizza Customization UI** | Angular | Lets guests and customers compose a personalized pizza from the components of a size, within the limits of each component type, or customize a predefined pizza (WEB08, `features/ordering`). The pizza studio draws the pizza in SVG as each component is chosen (`features/ordering/pizza-visual`); the 3D preview is *planned*. |
| **Pizza 3D Viewer** | Angular / Three.js | Displays interactive three-dimensional representations of customized pizzas. *Planned.* |
| **Order Management UI** | Angular | WEB08: order page (`/order`: products by category, product details, the pizza studio opened in place; `/create` redirects to it), cart with quote, delivery marker and submission (`/cart`), acknowledgement (`/orders/:orderId`) and the customer's order list (`/account/orders`). |
| **Privacy & Consents UI** | Angular | Lets the Customer grant or withdraw optional marketing consent (GDP01). The privacy notice and personal-data requests are *planned*. |
| **User Management Service** | Angular Service | Manages user profiles, personal information, and dietary restrictions. |
| **Catalogue Service** | Angular Service | Retrieves product and pizza catalogue information. |
| **Pizza Configuration Service** | Angular Service | `OrderApi.pizzaBuilderOptions()` reads sizes, component types and components (`GET /api/catalogue/pizza-builder`). |
| **Order Service** | Angular Service | `OrderApi` quotes, submits (with an idempotency key) and reads orders; `OrderDraftStore` keeps the draft in the browser session. |

The UI components are responsible for presenting information and handling user interactions.

Angular services coordinate communication with the Backend API and provide the information required by the corresponding interfaces.

The Pizza 3D Viewer handles interactive visualization using Three.js.

### 3.2 External Elements

The diagram identifies one external container that interacts with the Web Application.

| External Element | Technology | Interaction |
|---|---|---|
| **Backend API** | Node.js / Express | Provides customer profile, catalogue, pizza configuration, and order management endpoints accessed through REST / JSON. |

The Backend API is external to the Web Application container but belongs to the overall LaPrizza Information System.

The frontend accesses application data and business operations through the Backend API rather than communicating directly with the database.

### 3.3 Relationships and Dependencies

The following table describes the relationships represented in the component diagram.

| Source | Destination | Relationship |
|---|---|---|
| Application Shell & Navigation | User Profile UI | Provides navigation to profile management functionality. |
| Application Shell & Navigation | Product Catalogue UI | Provides navigation to catalogue consultation. |
| Application Shell & Navigation | Pizza Customization UI | Provides navigation to pizza customization. |
| Application Shell & Navigation | Order Management UI | Provides navigation to order management. |
| Application Shell & Navigation | Privacy & Consents UI | Provides navigation to the privacy notice and consents. |
| Privacy & Consents UI | User Management Service | Reads and changes the Customer's own marketing consent. |
| User Profile UI | User Management Service | Manages profile and dietary information. |
| Product Catalogue UI | Catalogue Service | Retrieves catalogue data. |
| Pizza Customization UI | Pizza Configuration Service | Retrieves pizza configuration data. |
| Pizza Customization UI | Pizza 3D Viewer | Updates the three-dimensional pizza visualization. |
| Order Management UI | Order Service | Creates and retrieves orders. |
| User Management Service | Backend API | Requests profile and dietary information operations through REST / JSON. |
| Catalogue Service | Backend API | Retrieves catalogue information through REST / JSON. |
| Pizza Configuration Service | Backend API | Retrieves pizza configurations through REST / JSON. |
| Order Service | Backend API | Submits and retrieves orders through REST / JSON. |

These relationships illustrate the logical dependencies between customer-facing components.

The UI components interact with Angular services rather than directly handling backend communication.

The Pizza Customization UI updates the Pizza 3D Viewer to reflect the selected pizza configuration.

The diagram does not prescribe individual Angular components, service methods, HTTP endpoints, or implementation-level call sequences.

### 3.4 Provided and Required Interfaces

The following table summarizes the main interfaces exposed and consumed by the frontend components.

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Application Shell & Navigation** | Application navigation and layouts | Angular routing and customer-facing UI components |
| **User Profile UI** | Profile and dietary information interface | User Management Service |
| **Product Catalogue UI** | Product and pizza catalogue interface | Catalogue Service |
| **Pizza Customization UI** | Pizza configuration interface | Pizza Configuration Service; Pizza 3D Viewer |
| **Pizza 3D Viewer** | Interactive pizza visualization | Pizza configuration information supplied by the Pizza Customization UI |
| **Order Management UI** | Order creation, consultation, and tracking interface | Order Service |
| **User Management Service** | Profile and dietary information operations | Backend API REST endpoints |
| **Catalogue Service** | Catalogue retrieval operations | Backend API REST endpoints |
| **Pizza Configuration Service** | Pizza configuration retrieval operations | Backend API REST endpoints |
| **Order Service** | Customer order operations | Backend API REST endpoints |

These interfaces represent logical architectural responsibilities.

They do not necessarily correspond to individual TypeScript interfaces, Angular components, or service method signatures.

The exact implementation details are defined at a more detailed design level.

## 4. Architectural Decisions and Constraints

### 4.1 Component-Based Frontend Organization

The Web Application follows a component-based architecture implemented using Angular.

Customer-facing functionality is separated into dedicated UI components and Angular services.

The main responsibilities are divided into:

- **Application Shell & Navigation:** provides the shared application structure and navigation.
- **UI Components:** present information and handle user interactions.
- **Angular Services:** coordinate data retrieval and communication with the Backend API.
- **Visualization Components:** provide interactive three-dimensional representations.

This separation promotes modularity and limits the coupling between presentation logic, backend communication, and visualization.

### 4.2 Separation Between UI Components and Application Services

The frontend distinguishes user interface responsibilities from application data access.

The User Profile UI, Product Catalogue UI, Pizza Customization UI, and Order Management UI delegate their corresponding operations to Angular services.

These services encapsulate communication with the Backend API through REST / JSON.

This organization prevents individual UI components from being responsible for managing HTTP communication details.

It also allows multiple interface components to reuse application services when necessary.

### 4.3 User Profile and Dietary Information Management

The User Profile UI provides functionality for consulting and updating personal information, dietary restrictions, allergies, and intolerances.

The User Management Service coordinates the corresponding operations and communicates with the Backend API.

The frontend is responsible for presenting and collecting this information, while the backend remains responsible for enforcing the associated business rules and authorization policies.

The underlying distinctions between user accounts, customers, and dietary information are defined in the Domain Model.

### 4.4 Product Catalogue Consultation

The Product Catalogue UI displays product and pizza catalogue information, including prices and allergens.

The Catalogue Service retrieves the required information from the Backend API.

This separation allows the catalogue interface to focus on presentation and user interaction while the service handles data retrieval.

Product definitions, categories, allergens, and pizza configurations remain managed by the corresponding backend capabilities.

### 4.5 Three-Dimensional Pizza Customization

The Pizza Customization UI allows users to select pizza sizes and components.

The Pizza Configuration Service retrieves the available pizza configuration information from the Backend API.

The Pizza 3D Viewer uses Angular and Three.js to display an interactive representation of the selected configuration.

The Pizza Customization UI coordinates changes to the visualization as users modify their selections.

This separation keeps three-dimensional rendering responsibilities distinct from configuration management and backend communication.

The frontend provides interactive visualization, while the backend remains responsible for validating the corresponding business rules and configuration constraints.

### 4.6 Order Management

The Order Management UI provides functionality for creating, reviewing, and tracking customer orders.

The Order Service coordinates the corresponding requests and communicates with the Backend API through REST / JSON.

Order-related business rules, consistency constraints, and persistence responsibilities remain within the backend.

The frontend focuses on presenting order information and supporting customer interactions. Guests and customers order without staff confirmation: the submission confirms the order (BCK12). The draft is kept in the browser session, survives a rejected submission and holds no personal data; each version of the draft has one idempotency key, so retrying never creates a second order. A guest's order token is kept for the browser session only ([ADR-0028](../adr/0028-order-access-for-guests-and-customers.md)). Details: [WEB08](../../user-stories/WEB/WEB08/README.md).

The underlying order concepts, including orders, order items, and customized pizza configurations, are defined in the Domain Model.

### 4.7 Internationalization

All pages use Transloco for English and Portuguese (WEB02). Because it is used by every page, it is not drawn in this diagram; it is shown in the [Module Decomposition View](05-module-decomposition.md).

### 4.8 Backend Communication and Data Ownership

The Web Application communicates with the Backend API through Angular services using REST / JSON.

The User Management Service, Catalogue Service, Pizza Configuration Service, and Order Service are responsible for requesting the corresponding backend operations.

The frontend does not access MongoDB directly.

Persistent application data, domain consistency, and authoritative business validation remain responsibilities of the Backend API.

This separation preserves the distinction between frontend presentation and backend business operations.

### 4.9 Authentication and Access Control

Customer-facing functionality may require authentication and authorization depending on the operation.

The frontend's authentication state, route protection, and CSRF handling are addressed separately in the Frontend Security Component View.

Frontend access controls support the user experience but do not replace backend authorization.

The Backend API remains responsible for enforcing access restrictions on protected operations.

## 5. Related Documentation

- [Container View](03-container.md) — identifies the Web Application and Backend API and describes their interactions.
- [Functional View](02-functional-view.md) — identifies customer-facing capabilities and actor interactions.
- [Customer Profile](../../domain/core-domain-model.md#31-customer-address-and-marketing-consent) · [Product Catalogue and Stock](../../domain/core-domain-model.md#33-product-and-product-category) · [Orders](../../domain/core-domain-model.md#314-customer-and-order)
- [Frontend Security Component View](frontend-security-view.md) — describes authentication state, route guards, and CSRF handling in the Web Application.
- [Frontend User Administration Component View](frontend-user-administration-view.md) — describes frontend user administration and account management functionality.
- [Frontend Restaurant Operations Component View](frontend-restaurant-operations-view.md) — describes operational management interfaces for products, stock, kitchens, preparation, and planning.
- [ADR-0001: Backend Architecture](../adr/0001-layered-monolithic-backend.md) — documents the backend architecture and the separation of business responsibilities from frontend presentation.
