# Frontend Restaurant Operations — Component View

## 1. Purpose

This view refines the [Web Application container](03-container.md) for restaurant operations. Each functional component groups the interaction, state and API access needed for one operational capability. Management Navigation opens those capabilities according to the user's role.

## 2. Primary Presentation

![LaPrizza Frontend Restaurant Operations Component Diagram](../diagrams/svg/frontend_restaurant_operations_component.svg)

[PlantUML source](../diagrams/puml/frontend_restaurant_operations_component.puml)

The diagram covers the operational capabilities available in the Angular SPA. Food preparation remains planned. The [Customer Experience View](frontend-customer-experience-view.md) covers the public and customer account journeys, and the [User Administration View](frontend-user-administration-view.md) covers account and role administration.

## 3. Element Catalog

| Component | Responsibility | Backend interaction |
|---|---|---|
| **Management Navigation** | Opens the management area and selects routes according to the user's roles. | The [Frontend Security View](frontend-security-view.md) details how the application obtains and applies permissions. |
| **Product and Pizza Catalogue** | Lets Manager maintain products, categories, allergens, pizza sizes, component types, size-specific values and predefined pizzas. Manager and Staff can consult the sellable catalogue and product information. | Reads catalogue data and sends product and pizza management requests. |
| **Stock Management** | Lets Manager consult current stock and record adjustments. | Reads and adjusts stock quantities. |
| **Customer Management** | Lets Manager search, consult and update customer records. | Reads and updates customer data. |
| **Kitchen Configuration** | Lets Manager inspect, create, import, edit, delete and activate layouts. | Manages stored configurations and calls the activation endpoint. |
| **Kitchen Visualization** | Lets Manager and Staff explore the active kitchen and assembly line in 3D. | Reads the current active layout. The [Kitchen Visualization Component View](kitchen-visualization-view.md) expands this flow. |
| **Materials Planning** | Lets Manager manage forecasts and supplier scenarios, run BOM and requirements calculations, and consult their results. | Exchanges planning inputs, calculation requests, results and eligible operational confirmations. |
| **Shared Resources** | Lets authorized users list and download shared documents. Administrator can also upload and delete them (SYS04). | Reads resource metadata and exchanges files. |

## 4. Key Relationships

Management Navigation routes users to the available capabilities. The frontend uses the backend REST API for every operation requiring persistent data. Backend authorization determines whether an operation may proceed. The backend remains responsible for business validation and persistence.

Kitchen Configuration links to the viewer route after managing the selection through the backend. Kitchen Visualization independently reads the selected layout from `GET /api/kitchen-configurations/active` on entry. The [Context Map](../../domain/context-map.md) describes the data ownership at this boundary.

The Materials Planning component interacts with the Backend API. The backend coordinates the Prolog integration, as described in the [Backend Planning and Optimization View](backend-planning-optimization-view.md).
