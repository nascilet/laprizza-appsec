# Functional View

## 1. Purpose

The Functional View presents the main capabilities of the LaPrizza Information System and identifies the actors that interact with them.

It provides a high-level perspective of **what the system supports**, without describing its internal implementation, software components, or deployment structure.

The view is represented through a UML Use Case Diagram.

## 2. Element Catalog

This section describes the actors, functional capabilities, and relationships represented in the Functional View Diagram.

### 2.1 Actors

The system interacts with five main actors:

| Actor | Description |
|---|---|
| **Guest** | Accesses publicly available functionality, including the product catalogue, product and allergen information, and privacy information. |
| **Customer** | Manages personal information, dietary restrictions, and consents; consults the catalogue; configures pizzas in 3D; and interacts with ordering functionality. |
| **Restaurant Staff** | Supports restaurant operations, including order management, food preparation, and kitchen visualization, and consults product information. |
| **LaPrizza Manager** | Manages business information, products, pizza definitions, stock, kitchen configurations, and operational planning. |
| **Administrator** | Manages user accounts, role assignments, activation invitations, and administrative data-protection requests. |

These actors represent functional roles rather than separate domain entities.

In particular, the Domain Model distinguishes `Customer` from `User`. A Customer may exist without system credentials, while direct access to protected functionality requires an associated user identity and appropriate authorization.

### 2.2 Functional Capabilities

The main capabilities of the LaPrizza Information System are organized into the following functional areas.

#### 2.2.1 Authentication and User Administration

This area includes:

- **Authenticate:** allow users to sign in and access functionality according to their assigned roles and permissions.
- **Activate Account:** allow users to activate their accounts through the account activation process.
- **Manage Users & Roles:** create, consult, update, and manage user accounts and their assigned roles.
- **Manage Activation Invitations:** issue and manage invitations used for account activation.

Authentication is shared by the actors that access protected operations, and every invited account (Customer, Restaurant Staff, LaPrizza Manager, or Administrator) activates itself through its invitation. User and role management, together with activation invitation management, are assigned to the Administrator.

#### 2.2.2 Customer and Privacy Management

This area includes:

- **Manage Customers:** register, consult, and update customer information, including relevant personal and business details.
- **Manage Own Profile & Dietary Restrictions:** allow customers to consult and update personal information, allergies, intolerances, and dietary restrictions.
- **Consult Privacy Notice:** provide access to information about the processing and protection of personal data.
- **Manage Consents:** allow customers to manage their personal data processing consents.
- **Submit Personal Data Requests:** allow customers to submit requests concerning their personal data.
- **Handle Data Protection Requests:** support the administrative processing of requests related to personal data protection.

The Customer manages personal information, consents, and personal data requests. The LaPrizza Manager manages customer information and participates in data-protection operations, while the Administrator handles administrative data-protection requests.

#### 2.2.3 Product and Pizza Catalogue

This area includes:

- **Manage Products:** create, consult, update, and deactivate products, including their commercial and operational characteristics.
- **Manage Product Categories:** create, consult, update, and manage product categories used to organize the catalogue.
- **Manage Allergens:** create, consult, update, and manage allergen definitions associated with products.
- **Manage Pizza Sizes & Components:** maintain pizza sizes, component types, and size-dependent configurations, including pricing and stock-consumption information.
- **Manage Predefined Pizzas:** create, consult, and update predefined pizzas and their default component configurations.
- **Consult Product Catalogue:** browse available products and pizza configurations.
- **Consult Product & Allergen Information:** consult product descriptions, ingredients, prices, and allergen information.
- **Configure Pizza in 3D:** interactively select and visualize pizza components through a three-dimensional interface.

The LaPrizza Manager maintains the catalogue and pizza definitions. Guests, Customers, and Restaurant Staff can consult catalogue and product information, while Customers can configure pizzas through the 3D interface.

The distinctions between products, predefined pizzas, and order-specific pizza configurations are defined in the Domain Model and are not repeated here.

#### 2.2.4 Order, Stock, and Kitchen Management

This area includes:

- **Manage Orders:** support order creation, consultation, and operational processing, including the selection of catalogue products and personalized pizza configurations.
- **Manage Stock:** consult available stock, replenish quantities, and record stock consumption for stock-controlled products.
- **Manage Kitchen Configurations:** create, consult, update, and maintain kitchen layouts and configurations.
- **Activate Kitchen Configuration:** select and activate a kitchen configuration for operational use.
- **Visualize Kitchen in 3D:** display kitchen configurations and resources through a three-dimensional interface.

Order Management is associated with Customers and Restaurant Staff. Stock and kitchen configuration management are assigned to the LaPrizza Manager.

Kitchen visualization is available to Restaurant Staff and the LaPrizza Manager.

The diagram presents these capabilities at a high level and does not specify individual operations or permissions within each use case.

#### 2.2.5 Food Preparation

This area describes capabilities planned beyond Sprint 2:

- **Manage Food Preparation:** monitor and update the progress of preparation activities associated with customer orders.
- **Schedule Food Preparation:** organize preparation activities according to operational requirements, activity dependencies, and available kitchen resources.

Restaurant Staff interacts with food preparation management, while the LaPrizza Manager interacts with preparation scheduling.

The underlying concepts of preparation activities, kitchen resources, and schedules are described in the Domain Model.

#### 2.2.6 Planning and Optimization

This area includes:

- **Manage Consumption Forecasts:** create, consult, and manage product consumption forecasts used in operational planning.
- **Export Products as JSON:** export relevant product information in a structured format for planning operations.
- **Import & Validate Supplier Scenarios:** import supplier information and validate scenarios used in planning.
- **Execute BOM & Requirements Planning:** calculate material requirements based on product definitions, consumption forecasts, and planning constraints.
- **Consult Planning Results:** review the results produced by planning operations.
- **Confirm Operational BOM Consumption:** explicitly deduct stock for an eligible completed operational BOM calculation. The forecast workflow presents replenishment proposals. Confirmation of purchase orders remains planned.

These capabilities are primarily associated with the LaPrizza Manager.

Planning and optimization operations are supported by the dedicated AI Planning Service identified in the system architecture. Its technical integration is described in the structural architecture views and the corresponding Architecture Decision Records.


#### 2.2.7 Shared Resources

This area includes:

- **Consult Shared Resources:** allow every authenticated user to list and download shared restaurant documents (SYS04).
- **Manage Shared Resources:** allow Administrators to upload and delete shared documents.

### 2.3 Actor–Function Relationships

The Functional View Diagram identifies the following primary interactions:

| Actor | Main Use Cases |
|---|---|
| **Guest** | Authenticate; Consult Product Catalogue; Consult Product & Allergen Information; Consult Privacy Notice |
| **Customer** | Authenticate; Activate Account; Consult Shared Resources; Consult Product Catalogue; Consult Product & Allergen Information; Consult Privacy Notice; Manage Own Profile & Dietary Restrictions; Manage Consents; Submit Personal Data Requests; Configure Pizza in 3D; Manage Orders |
| **Restaurant Staff** | Authenticate; Activate Account; Consult Shared Resources; Consult Product Catalogue; Consult Product & Allergen Information; Visualize Kitchen in 3D; Manage Orders; Manage Food Preparation |
| **LaPrizza Manager** | Authenticate; Activate Account; Consult Shared Resources; Manage Customers; Manage Products; Manage Product Categories; Manage Allergens; Manage Pizza Sizes & Components; Manage Predefined Pizzas; Manage Stock; Manage Kitchen Configurations; Activate Kitchen Configuration; Visualize Kitchen in 3D; Manage Consumption Forecasts; Export Products as JSON; Import & Validate Supplier Scenarios; Execute BOM & Requirements Planning; Consult Planning Results; Confirm Operational BOM Consumption; Schedule Food Preparation (planned); Handle Data Protection Requests |
| **Administrator** | Authenticate; Activate Account; Manage Users & Roles; Manage Activation Invitations; Handle Data Protection Requests; Consult Shared Resources; Manage Shared Resources |

These associations indicate which actors interact with each high-level capability. They do not define the complete authorization matrix, detailed workflows, or individual API permissions.

## 3. Primary Presentation

The following UML Use Case Diagram illustrates the system boundary, principal actors, and high-level functional capabilities of LaPrizza.

![LaPrizza Functional View](../diagrams/svg/functional-view.svg)

**PlantUML source:** [functional-view.puml](../diagrams/puml/functional-view.puml)

The diagram is intentionally abstract. It represents user-facing and operational capabilities rather than internal software modules or domain object relationships.

## 4. Scope and Relationship to the Domain Model

The Functional View and Domain Model describe complementary aspects of LaPrizza.

The **Functional View (ARC02)** identifies system capabilities and actor interactions. The **Domain Model (ARC01)** defines the underlying business concepts, their relationships, invariants, and modelling decisions.

For example, the *Manage Orders* use case identifies an operational capability, while the Domain Model defines concepts such as `Order`, `OrderItem`, and their consistency rules.

Similarly, *Schedule Food Preparation* identifies an operational capability, while the Domain Model describes `PreparationActivity`, `KitchenResource`, and `FoodPreparationSchedule`.

The *Execute BOM & Requirements Planning* use case represents a planning capability, while the corresponding domain concepts define the information and constraints used by the planning process.

This separation avoids duplicating domain rules and prevents the functional diagram from being interpreted as a class diagram, module decomposition, or implementation design.

The Functional View represents the intended capabilities of the LaPrizza Information System as a whole, independently of its internal implementation or deployment structure.

## 5. Related Documentation

- [System Context View](01-system-context.md) — identifies the system boundary, main actors, and their interactions with LaPrizza.
- [Core Domain Model](../../domain/core-domain-model.md)
