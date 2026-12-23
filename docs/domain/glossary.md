# **Domain Glossary**

This document defines the main concepts and terminology used within the LaPrizza business domain. Its purpose is to establish a common vocabulary for requirements analysis, domain modeling, system design, API specifications, and implementation.

The business concepts are used in the [Core Domain Model](core-domain-model.md), [Kitchen Configuration](kitchen-configuration.md), and [Planning Management](planning-management.md) documents and in the [Context Map](context-map.md).

The glossary also clarifies potentially ambiguous concepts and their business responsibilities to promote consistent terminology across project artifacts.

## 1. Business Concepts

| Concept | Description | Responsibility |
|---|---|---|
| **Acceptance Sequence** | Strictly increasing number given to each pizza when its order is confirmed. | Record the arrival order of pizzas and break ties between equal confirmation times, without deciding the processing order, which belongs to the preparation plan. |
| **Address** | Location information associated with a Customer. | Represent an address belonging to a Customer, independently of the Customer's system credentials or roles. |
| **Aggregate (Material)** | Product composed of other Products and used in pizzas, such as a dough. Not to be confused with an Aggregate of the domain model, which is a consistency boundary. | Be used from available stock first. Only the missing quantity is expanded into its Recipe when the Product is produced internally, or replenished directly when it is purchased. |
| **Allergen** | Substance that may cause an allergic reaction and may be associated with one or more Products. | Identify potential food-safety concerns associated with Products and pizza configurations. The allergens of a configured pizza depend on its selected components. |
| **Assembly Line** | Automated pizza assembly line defined by a Kitchen Configuration. | Establish the flow direction, the main counter, and the equipment that takes part in or supports the flow. |
| **Assembly Order** | Relative position of a Pizza Component Type in the assembly of a pizza. | Establish an unambiguous assembly sequence. No two Pizza Component Types may share the same assembly order. |
| **Bill of Materials** | Materials and quantities needed to satisfy a production requirement. | Determine the required ingredients and intermediate Products, considering Recipes, pizza configurations, and available stock without double-counting. |
| **BOM Calculation** | Recorded calculation of the material requirements of submitted pizza orders. | Preserve the orders, captured inputs, mode, and result. An operational calculation without shortages may have its consumption confirmed once. |
| **BOM Inputs** | Stock and BOM version captured for a BOM Calculation. | Preserve the conditions under which the result of the calculation was obtained. |
| **BOM Mode** | Indication of whether the orders of a BOM Calculation are simulated or operational. | Determine whether the stock consumed by the orders may be confirmed. Simulated orders never change stock. |
| **BOM Result** | Outcome of evaluating submitted pizza orders against available stock. | Present the Material Requirements of the orders and whether replenishment is needed. |
| **Component Cardinality** | Minimum and maximum number of Pizza Components of a given Pizza Component Type allowed in a Pizza Configuration. | Determine whether a component type is mandatory or optional and how many components of that type may be selected. The maximum may be unbounded. |
| **Component Size Configuration** | Size-dependent information associated with a Pizza Component for a particular Pizza Size. | Define the component's price and number of Stock Units consumed for that Pizza Size. A component may have different configurations for different sizes. |
| **Configuration Revision** | Immutable numbered version of a Kitchen Configuration, created by every change to its content. | Let saved plans and playback use the layout and resources they were made with. |
| **Configuration Rule** | Business constraint governing the participation of Pizza Components in a Pizza Configuration. | Enforce restrictions based on Pizza Component Types, including Component Cardinality and Assembly Order. |
| **Consumption Confirmation** | Explicit decision to withdraw the stock consumed by the orders of an operational BOM Calculation. | Record when and by whom the decision was made and the quantities withdrawn. Calculations alone never change stock. |
| **Consumption Forecast** | Estimate of expected Product consumption over a defined period. | Provide dated demand for sellable Products, optionally distinguished by Pizza Size, to support material planning. |
| **Customer** | Person who interacts with LaPrizza as a customer. | Represent customer identification, contact information, addresses, preferences, and relevant dietary information. The Customer concept is distinct from the User's authentication and authorization responsibilities. |
| **Customer Number** | Business identifier of a Customer. | Identify the Customer permanently, without using personal data. |
| **Default Pizza Configuration** | Predefined set of Pizza Components associated with a Predefined Pizza, without being bound to a particular Pizza Size. | Establish the standard composition of a catalogue pizza and provide a starting point for customization. |
| **Delivery Marker** | Code from M01 to M99 placed on the table an order must be delivered to. | Identify the table of delivery of an incomplete order; reusable only after every pizza of that order is complete. It is not a permanent table identifier nor an access credential. |
| **Dietary Consent** | Explicit consent of a Customer to record dietary restrictions, which may reveal health information. | Be required to add a restriction. It is never granted by default, only the Customer gives or withdraws it, and withdrawing it removes the restrictions. |
| **Dietary Restriction** | Known food intolerance or other relevant dietary restriction recorded for a Customer. | Represent dietary information that may be related to Allergens to identify potential incompatibilities with Products or configured pizzas. |
| **Equipment Category** | Classification of Kitchen Equipment as general kitchen equipment or assembly-line equipment. | Distinguish the purpose of the equipment within a Kitchen Configuration. |
| **Equipment Dimensions** | Width, depth, and height of an item of Kitchen Equipment. | Describe the size of the equipment, independently of where it is placed. |
| **Flow Direction** | Direction in which pizzas advance along the Assembly Line: left to right or right to left. | Determine the start and the end of the Assembly Line. |
| **Food Preparation Schedule** | Plan describing the sequencing, timing, and resource allocation of Preparation Activities. | Coordinate pending preparation work while respecting Preparation Dependencies and Kitchen Resource constraints. The schedule may be revised as operational conditions change. |
| **Forecast Entry** | Expected quantity of a Product for a particular date within a Consumption Forecast. | Specify daily demand and, where relevant, the Pizza Size to which the quantity applies. |
| **Inactive Product** | Product that is no longer actively used by LaPrizza but remains recorded in the system. | Prevent its use in applicable new business operations while preserving historical information. Unlike Product Availability, inactivity is not merely a temporary stock-related condition. |
| **Kitchen Configuration** | Saved arrangement of the restaurant kitchen and its equipment or assembly-line elements. | Define a kitchen layout that can be viewed, edited, and activated while retaining alternative configurations. |
| **Kitchen Dimensions** | Width, depth, and height of the space described by a Kitchen Configuration. | Establish the spatial boundaries within which kitchen elements are placed. |
| **Kitchen Element Placement** | Position, rotation, and scale of Kitchen Equipment within a Kitchen Configuration. | Describe where the equipment appears in the kitchen layout. |
| **Kitchen Equipment** | Counter, oven, refrigerator, or other item included in a Kitchen Configuration. | Identify an item of the layout, its type, dimensions, and placement. It may represent a Kitchen Resource. |
| **Kitchen Resource** | Assembly employee or oven of a Kitchen Configuration, with its capacity. | Represent the resources to which Preparation Activities are assigned, subject to availability and capacity constraints, and link them to the 3D objects that show them. Called an operational resource in BCK13. |
| **Lead Time** | Number of calendar days between placing a purchase order and its delivery. | Determine whether a Supplier Offer can satisfy a requirement on the date it is needed. |
| **Main Counter** | Counter on which the Assembly Line is arranged. | Support the Assembly Line. Each Assembly Line has exactly one. |
| **Manager** | Role assigned to Users responsible for managing LaPrizza's business information. | Authorize management operations involving customers, products, categories, allergens, pizza sizes, component types, component configurations, stock, and predefined pizzas. |
| **Marketing Consent** | Customer preference or consent regarding marketing communications and optional uses of personal data. | Record and manage marketing choices separately from the information required for ordinary restaurant operations. |
| **Material Requirement** | Quantity of a Product needed to satisfy demand from a forecast or from submitted orders. | Record the required, available, withdrawn, remaining, and missing quantities in a calculation result, and the date on which the Product is needed when demand is planned by day. |
| **Measurement Unit** | Fixed measure in which a Product's Stock Units are counted: unit, gram or millilitre. | Make stock quantities readable without converting between measures; it does not take part in stock or planning calculations. |
| **Order** | Client request composed of Order Items, created when the client's submission is accepted. | Represent what an identified Customer or a guest ordered and its progression through LaPrizza's operational process. The accepted submission is its confirmation; an Order is never empty. |
| **Order Access Token** | Secret returned once to a guest when the order is confirmed. | Let a guest read their own order later without an account. |
| **Order Group** | Set of pizzas of one confirmed order, also called table-service group. | Keep each order separate for planning and metrics, even when a delivery marker is reused; simulated pizzas use explicitly identified synthetic groups. |
| **Order Item** | Individual entry within an Order, representing an ordered catalogue Product or a Personalized Pizza. | Preserve the ordered item, its quantity, the applicable unit price, and, when relevant, its specific pizza configuration, independently of later catalogue changes. |
| **Order Quote** | Validation and pricing of an intended Order before it is submitted. | Let the client review the contents and price of a draft without creating an Order, reserving a delivery marker, or changing stock. |
| **Order Status** | State representing the overall operational progress of an Order: confirmed, in preparation, or ready. | Summarize the progress of the Order's pizzas; an Order is ready only when every one of its pizzas is completed. |
| **Personalized Pizza** | Order-specific Pizza Configuration, typically derived from a Predefined Pizza through Customer customization. | Preserve the selected Pizza Size and components of a customized pizza without creating a separate catalogue Product. |
| **Pizza Component** | Role assigned to a Product that is suitable for use in pizza configuration and preparation. | Identify Products that may participate in pizzas. Each Pizza Component is associated with exactly one Pizza Component Type; it remains a Product rather than becoming an unrelated business item. |
| **Pizza Component Type** | Configurable business classification describing the role of a Pizza Component in a pizza. | Classify components, such as dough, sauce, cheese, or toppings, and provide the basis for Configuration Rules. Unlike Product Category, it governs participation in pizza configuration. |
| **Pizza Configuration** | Selection of Pizza Components defining the composition of a pizza. | Represent pizza composition. An order-specific configuration also identifies its selected Pizza Size and provides the basis for determining price, allergens, and stock consumption. |
| **Pizza Price** | Selling price determined for a pizza according to its applicable configuration and size. | Represent the price calculated from the relevant pizza pricing rules, rather than treating the pizza as a Product with a necessarily fixed direct selling price. |
| **Pizza Size** | Commercial size in which a pizza may be offered. | Characterize the selected size and provide a basis for size-dependent component pricing and stock consumption. |
| **Pizza Work Item** | One ordered pizza waiting for, undergoing, or having completed preparation. | Make each pizza of an Order separately identifiable in the preparation queue, planning and execution, and record its progress. |
| **Plan Origin** | Moment from which every time of a preparation schedule is measured, in seconds. | Give all activities and resources a common time reference, so that overlapping intervals represent parallel work. |
| **Plan Revision** | Comparison of a revised preparation schedule with the previous one over the same Order groups. | Show the old and new allocation, objective values, affected pizzas, membership changes and conflicts of the previous schedule before a revised schedule is confirmed (AI08). |
| **Plan Status** | Summary of the outcome of a Planning Result. | Distinguish a complete plan, a plan that depends on unconfirmed supply capacity, and a plan with unmet requirements. |
| **Planning Execution** | Recorded run of requirements planning for a Consumption Forecast. | Keep the reference date, captured inputs, and result of the run together. |
| **Planning Input Snapshot** | Immutable copy of the Order groups, Kitchen Resources, their availability and the preparation timing rules captured at one moment for scheduling. | Ensure that every scheduling method and report uses the same inputs and that a schedule can be traced back to them. |
| **Planning Inputs** | Forecast version, stock, BOM version, and supplier scenario version captured for a Planning Execution. | Preserve the conditions under which a result was obtained. |
| **Planning Reference Date** | Date from which a Planning Execution considers that purchases can be placed. | Prevent proposed order dates from preceding it. |
| **Planning Result** | Outcome of evaluating the demand of a Consumption Forecast against available stock and relevant supplier conditions. | Present material requirements, shortages, and replenishment proposals, associated with the inputs of its Planning Execution. |
| **Predefined Pizza** | Sellable Product associated with a Default Pizza Configuration. | Represent a catalogue pizza with a standard selection of Pizza Components, offered in the Pizza Sizes for which all its components are configured. Unlike a Personalized Pizza, it is a catalogue Product. |
| **Preparation Activity** | Unit of preparation work required for a Pizza Work Item: assembly or cooking. | Represent preparation work, including expected duration, dependencies, and the type of Kitchen Resource required. Each pizza requires assembly followed by cooking. |
| **Preparation Dependency** | Sequencing constraint between Preparation Activities. | Express that one Preparation Activity depends on the completion of another, preventing an invalid preparation sequence. |
| **Preparation Requirements** | Operational information describing the work needed to prepare a Product or fulfil an Order Item. | Provide the basis for determining Preparation Activities, their expected durations, resource needs, and dependencies. |
| **Preparation Status** | Progress of a Preparation Activity: waiting, in progress, or completed. | Describe the progress of the work itself. A waiting activity with an assigned time is scheduled. |
| **Preparation Timing Rules** | Versioned parameters of the assembly and cooking time rules, with the timing role of each pizza component type. | Provide the inputs from which the planning service calculates activity durations; one version is active at a time. |
| **Product** | Item managed by LaPrizza. | Represent an item that may be sellable, stock-controlled, used as a Pizza Component, produced internally, purchased externally, or combine several of these characteristics. |
| **Product Availability** | Operational condition indicating whether a Product is currently available for ordering. | Determine whether a sellable Product can be ordered based on applicable conditions, including stock. A Product may be active and sellable but temporarily unavailable. |
| **Product Catalogue** | Set of Products currently offered for sale by LaPrizza, together with their commercial information. | Allow Customers to consult offered Products, prices, allergens, and, for Predefined Pizzas, their default configurations and available Pizza Sizes. |
| **Product Category** | Business classification used to organize Products. | Group Products for catalogue and management purposes. Unlike Pizza Component Type, it does not define a component's role in pizza assembly. A category may be marked for predefined pizzas; only such categories can classify Predefined Pizzas. |
| **Production Mode** | Indication of whether a Product is produced internally or purchased externally. | Determine whether an unmet Product requirement is expanded through its Recipe or treated as a replenishment need. |
| **Readiness Gap** | Time between the first and the last pizza of an Order group finishing cooking. | Measure how far apart the pizzas of a table become ready; zero for a single pizza. It decides between schedules only when their total Table Waiting Time is equal. |
| **Recipe** | Composition describing the Products required to produce another Product internally. | Support the calculation of ingredients and intermediate Products needed for internal production. |
| **Recipe Item** | Ingredient Product and quantity specified within a Recipe. | Identify an input required to produce the Product described by the Recipe. |
| **Replenishment Proposal** | Suggested purchase quantity and timing for a Product whose available stock is insufficient. | Identify the Product, supplier offer, proposed order date, and expected delivery date without placing an actual purchase order. |
| **Resource Allocation** | Capacity of a Kitchen Resource reserved for a Scheduled Activity. | Ensure that the capacity reserved over a period does not exceed the capacity of the resource. |
| **Resource Availability** | Period during which a Kitchen Resource, or some slots of an oven, cannot be used, recorded with a reason. | Constrain planning and replanning without changing the Kitchen Configuration; kept in history, including when revoked. |
| **Resource Capacity** | Number of pizzas a Kitchen Resource handles at the same time: one for an assembly employee, its slots for an oven. | Constrain the allocation of Preparation Activities to prevent resource over-allocation. |
| **Restaurant Staff** | Person working at LaPrizza who uses the system to support restaurant management or operations. | Represent an operational actor through a User and assigned Roles rather than introducing a separate domain identity solely for staff. |
| **Scenario Product** | Product listed in a Supplier Scenario. | Group the Supplier Offers of the Product and keep it visible when it has none. |
| **Scheduled Activity** | Preparation Activity with an assigned start and end time in a Food Preparation Schedule. | Associate the activity with its planned time and resource allocations. |
| **Sellable Product** | Product designated for direct sale to Customers, including Predefined Pizzas. | Identify Products that may be commercially offered. Being sellable does not necessarily mean currently available for ordering. |
| **Selling Information** | Commercial information of a Sellable Product whose price is defined directly. | Define its direct selling price and, when the Product is stock-controlled, the Stock Units consumed per sale. Pizza prices are instead derived from the applicable pizza configuration and pricing rules. |
| **Shortage** | Quantity of a Product that is required but not available. | Make unmet requirements visible without representing negative stock. |
| **Simulation** | Calculation that uses at least one simulated input, such as simulated orders or estimated supplier conditions. | Be identified as such and never change operational stock. |
| **Stock Consumption** | Number of Stock Units consumed through the sale or operational use of a Product. | Determine the reduction in available stock. For Pizza Components, consumption may depend on the selected Pizza Size. |
| **Stock Information** | Information concerning the currently available quantity of a Stock-Controlled Product. | Maintain and expose the current stock quantity, distinguishing available stock from operations that increase or decrease it. |
| **Stock Replenishment** | Increase in the available Stock Units of a Stock-Controlled Product. | Represent the addition of operational stock, as opposed to a Replenishment Proposal, which does not itself change stock. |
| **Stock Snapshot** | Record of Product stock quantities at the time used as the starting point for a planning calculation. | Preserve the inventory position used for planning without changing operational stock. |
| **Stock Snapshot Item** | Available quantity of a particular Product recorded in a Stock Snapshot. | Provide the initial stock balance of that Product for material calculations. |
| **Stock Unit** | Abstract and product-specific unit used for stock-control purposes. | Represent stock quantities and consumption as non-negative integer values without modeling physical measurement units or conversions. |
| **Stock Withdrawal** | Quantity of a Product withdrawn by a Consumption Confirmation. | Record the stock effectively consumed by operational orders. |
| **Stock-Controlled Product** | Product whose available quantity is subject to stock control. | Identify Products for which LaPrizza maintains stock quantities. A Stock-Controlled Product may also be sellable or designated as a Pizza Component. |
| **Submitted Order** | Pizza order evaluated by a BOM Calculation. | Identify the pizzas, sizes, and quantities to evaluate, and the corresponding Order when it exists. |
| **Submitted Order Item** | Pizza, size, and quantity requested within a Submitted Order. | Provide the demand from which a BOM Calculation determines material requirements. |
| **Supplier** | External source from which LaPrizza may obtain purchased Products. | Identify the provider associated with purchasing conditions and offers. |
| **Supplier Offer** | Terms under which a Supplier can provide a Product. | Specify quoted price in euros, stock-unit quantity, delivery lead time, and any supply limit used for replenishment planning. |
| **Supplier Scenario** | Named and versioned collection of Supplier Offers considered together. | Represent confirmed or simulated supplier conditions used when comparing replenishment options. |
| **Supplier Scenario Source** | Origin of the conditions in a Supplier Scenario: prepared manually, prepared with LLM assistance, or quoted by suppliers. | Determine whether the scenario is simulated. Only conditions quoted by suppliers are not. |
| **Supply Limit** | Maximum quantity that a Supplier states it can provide under a Supplier Offer. | Limit the quantity proposed. When it is not stated, capacity is neither zero nor verified as unlimited. |
| **Table Readiness** | First and last readiness times of an Order group in a schedule, with its Table Waiting Time and Readiness Gap. | Report the scheduling objectives for each group. |
| **Table Waiting Time** | Time from the confirmation of an Order until its last pizza finishes cooking. | Measure how long a table waits for its pizzas; the total over all Order groups is the first scheduling objective. Serving is not included. |
| **Timing Role** | Part a pizza component type plays in the timing rules: dough, sauce, cheese or topping. | Determine how each component counts in the assembly and cooking times. |
| **Wall** | Side of the kitchen (back, front, left, or right) described by a Kitchen Configuration. | Describe the finish of that side (brick or painted) and its openings. |
| **Wall Opening** | Door or window in a Wall. | Describe the position and dimensions of the opening. |

## 2. Identity and Access

Terms related to accounts, authentication, and authorization. They are not part of the domain model.

| Concept | Description | Responsibility |
|---|---|---|
| **Account** | Record that allows a User to access the system. | Hold the status and the assigned Roles of the User. Only an active account may establish a session. |
| **Account Activation** | Process by which the intended recipient of an Activation Invitation enables an inactive account. | Enable only the Roles already assigned. It never grants marketing consent. |
| **Activation Invitation** | Unique invitation sent to the intended email address of a newly created inactive account. | Allow the account to be activated. It expires, can be revoked or replaced, and cannot be used again after activation. |
| **Administrator** | Role responsible for website accounts. | Manage accounts, activation invitations, roles, and permissions, and handle account-related data-protection requests. Restaurant management requires an additional Role. |
| **Authentication** | Verification of the identity of a User. | Establish who the User is. It does not, by itself, grant access to protected functionality. |
| **Authorization** | Verification of what a User is permitted to do. | Allow or deny each protected operation according to the Roles of the User and the ownership of the data. |
| **Credentials** | Information used by a User to prove their identity when authenticating. | Support secure authentication. Credentials establish identity, while assigned Roles determine permitted operations. |
| **Customer (Role)** | Role assigned automatically to every new account. | Allow the User to consult the catalogue, manage their own consents, and submit requests about their own personal data. Distinct from the Customer business concept. |
| **External Authentication** | Authentication through an external Identity Provider. | Establish a verified identity without LaPrizza collecting or storing the password used at the provider. |
| **Guest** | Unauthenticated visitor. | Browse the public catalogue, allergen information, and privacy notice, and quote and submit pizza orders without an account; a guest consults their Order only through its protected access reference. It applies automatically and is not assigned. |
| **Identity Provider** | External service that authenticates Users on behalf of LaPrizza. | Verify the identity of Users who choose external authentication. |
| **Local Authentication** | Authentication with an account identifier and a password checked by LaPrizza. | Allow access without an external Identity Provider. |
| **Multi-Factor Authentication (MFA)** | Authentication that requires more than one proof of identity. | Protect administrative access after a failed authentication attempt. |
| **Password Recovery** | Time-limited, single-use process for defining a new password. | Verify that the person controls the intended account before the password is changed. |
| **Permission** | Operation that a Role is allowed to perform. | Limit access to what is needed for each responsibility. |
| **Role** | Business authorization role assigned to a User. | Determine which operations a User is authorized to perform. A Manager is an example of a Role. |
| **Session** | Period during which an authenticated User interacts with the system. | Identify the User in protected operations until it expires or the User logs out. |
| **User** | Person identified within the LaPrizza Information System. | Represent a system identity whose permitted operations depend on assigned Roles. Authentication and authorization are distinct from Customer business information. |

## 3. Web Application, Visualization, and Artificial Intelligence

Terms related to the technological components of the system.

| Concept | Description | Responsibility |
|---|---|---|
| **AI Planning Service** | Service that performs the Bill of Materials and Requirements Planning calculations. | Calculate requirements and proposals from the data supplied by the Backend API. It never changes stock or places orders. |
| **Artificial Neural Network (ANN)** | Computational model that learns patterns from data. | Be studied as a possible support for restaurant management, such as demand forecasting. |
| **Backend API** | Part of the system that exposes the business functionality through REST. | Own the business data, enforce the business rules, and control access to them. |
| **Configuration JSON** | Document that describes a Kitchen Configuration. | Allow a layout to be created, imported, edited, and read by the Kitchen Viewer. |
| **Kitchen Viewer** | Interactive 3D representation of the active Kitchen Configuration. | Allow Managers and Restaurant Staff to explore the kitchen and its Assembly Line. |
| **Knowledge Base** | Set of facts and rules used by a Prolog calculation. | Represent, with consistent identifiers and units, the data captured for that calculation. |
| **Large Language Model (LLM)** | Generative AI model that produces text from instructions. | Optionally assist in preparing supplier data, which is then identified as simulated. |
| **Prolog** | Logic programming language. | Implement the Bill of Materials, Requirements Planning, and supplier selection rules. |
| **Requirements Planning** | Calculation of the materials and purchases needed to meet a Consumption Forecast. | Determine daily requirements, select suppliers, and propose replenishment, while identifying unmet needs. |
| **REST API** | Interface through which the components of the system exchange information over HTTP. | Provide documented access to the functionality of the Backend API and of the AI Planning Service. |
| **Single-Page Application (SPA)** | Web Application that provides a single interface for all the website Roles. | Present the business functionality, the Kitchen Viewer, and planning, adapting navigation to the Roles of the User. |
| **Supplier JSON** | Document that lists suppliers and the offers available for existing Products. | Allow a Supplier Scenario to be prepared, validated, inspected, and confirmed before it is saved. |

## 4. Systems Administration and Business Continuity

Terms related to deployment, access control, and recovery.

| Concept | Description | Responsibility |
|---|---|---|
| **Allowed Endpoint** | Client address or network from which access to the system is permitted. | Restrict access to the approved network context. It complements authentication and authorization. |
| **Backup** | Copy of system data kept for recovery. | Allow data to be restored after deletion, corruption, or failure, while protecting its confidentiality. |
| **Deployment Pipeline** | Automated sequence that builds, validates, and deploys a system module. | Make deployments repeatable. A failed validation prevents a deployment from being presented as successful. |
| **Minimum Business Continuity Objective (MBCO)** | Minimum level of service that is acceptable during a disruption. | Define the capacity and capabilities kept in degraded operation and the maximum acceptable downtime. |
| **Operational Risk** | Possible event that may affect the services or information of the system. | Be assessed by likelihood and impact, with mitigation measures and a remaining risk. |
| **Recovery Point Objective (RPO)** | Maximum amount of data, measured in time, that may be lost after an incident. | Justify the frequency of backups. |
| **Shared Resource Folder** | Folder with restaurant documents available to authenticated users. | Distribute documents with controlled access. It must not contain customer data, credentials, or backups. |
| **Staging Environment** | Isolated environment used to validate a version before it is used in production. | Support validation with access restricted to the approved network. |
| **System Administrator** | Person responsible for infrastructure, deployment, backups, and recovery. | Operate the infrastructure. It is not a website Role and grants no access to website functionality. |
| **Virtual Private Network (VPN)** | Protected connection to a private network. | Allow access to restricted environments from outside the institutional network. |
| **Work Recovery Time (WRT)** | Time needed to verify recovered data and services before normal work resumes. | Complete the recovery after the systems are restored. |

## 5. Data Protection

Terms related to the processing of personal data.

| Concept | Description | Responsibility |
|---|---|---|
| **Consent** | Free, specific, informed, and unambiguous agreement of a Data Subject to the processing of personal data for a purpose. | Support optional uses of personal data, such as marketing. It may be withdrawn at any time. |
| **Data Controller** | Entity that determines the purposes and means of processing personal data. | Be responsible for complying with data-protection law. In this system it is LaPrizza. |
| **Data Processor** | Entity that processes personal data on behalf of the Data Controller. | Process personal data only under the instructions of the Data Controller. |
| **Data Subject** | Identified or identifiable person to whom personal data relates. | Exercise rights over their own data, such as access, rectification, and erasure. |
| **GDPR** | General Data Protection Regulation of the European Union. | Establish the rules for processing personal data. |
| **Personal Data** | Information relating to an identified or identifiable person. | Be processed only for authorized purposes and by those who need it. Dietary information requires particular care. |
| **Personal Data Breach** | Breach of security that leads to the accidental or unlawful destruction, loss, alteration, disclosure of, or access to personal data. | Be notified to the Supervisory Authority and, when it is likely to pose a high risk, communicated to the Data Subjects. |
| **Privacy Notice** | Information made available about how personal data is processed. | Explain which data is processed, why, by whom, and what rights Data Subjects have. |
| **Processing** | Any operation performed on personal data, such as collection, storage, use, or erasure. | Have a purpose and a legal basis. |
| **Supervisory Authority** | Public authority responsible for monitoring the application of data-protection law. | Receive breach notifications. In Portugal it is the CNPD. |
