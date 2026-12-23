# Core Domain Model

## 1. Purpose

This document describes the conceptual business domain model of the LaPrizza
information system: customers, catalogue and stock, orders, and food preparation.
Two parts of the domain have their own documents:

- [Kitchen Configuration](kitchen-configuration.md);
- [Planning Management](planning-management.md).

Sections 3 and 4 are numbered continuously across the three documents, so that each
number identifies a single section of the domain model:

| Document | Relationships | Rules |
|---|---|---|
| Core Domain Model | 3.1–3.21 | 4.1–4.11 |
| Kitchen Configuration | 3.22 | 4.12, 4.17–4.20 |
| Planning Management | 3.23–3.26 | 4.13–4.16 |

The model identifies the principal business concepts, their responsibilities,
relationships, constraints, and relevant business rules. It provides a common
domain foundation for the different functional and technological areas of the
system.

---

## 2. Domain Concepts

The principal concepts and terminology of the LaPrizza domain are documented
in the [Domain Glossary](glossary.md). The relationships between them are shown
in the [Context Map](context-map.md). The structural diagrams are presented in
[Section 5.2](#52-aggregate-boundaries-and-aggregate-roots), next to the Aggregates they describe. An Aggregate
referenced from another diagram is shown only by its root and identity.

![Context Map](diagrams/svg/context-map.svg)

The domain includes concepts related to:

- customers, addresses, and marketing consent;
- dietary restrictions;
- products, product categories, and allergens;
- pizza sizes, components, and component types;
- component size configurations;
- pizza configurations and predefined pizzas;
- stock control;
- customer and guest orders, order items, and delivery markers;
- the pizzas waiting to be prepared;
- food preparation activities and their schedule;
- product recipes and production or purchase classification.

These concepts represent business concepts and do not necessarily correspond
directly to software classes, persistence entities, database tables, or other
implementation artefacts. Authentication identities, roles, access control, and external
identity providers are deliberately outside the scope of this conceptual business model.

---

## 3. Domain Relationships

### 3.1 Customer, Address, and Marketing Consent

A `Customer` represents a person who interacts with LaPrizza as a customer of the restaurant. Each Customer has identifying and contact information, including a name, email address, and telephone number. A Customer may be registered without having placed any Orders.

A Customer may have up to ten `Address` entries associated with their profile, and the same address is represented only once. Each Address contains the street, city, and postal code, allowing the restaurant to maintain the customer's relevant address information.

Customers may also provide `MarketingConsent`, indicating whether they agree to receive marketing communications from LaPrizza. This consent is optional and is maintained independently of the Customer's contact information. It is never granted by default: registration, account activation, and authentication leave it withdrawn unless the Customer explicitly opts in. Each decision records when it was made, and only the Customer can grant or withdraw their own consent.

A Customer may also declare dietary restrictions, which are considered when identifying Products that may not be suitable for their dietary needs.

### 3.2 Customer and Dietary Restriction

A `Customer` may have zero or multiple `DietaryRestrictions`, representing
known food intolerances or other relevant dietary constraints associated with
that Customer.

DietaryRestrictions are kept conceptually separate from `Allergen`.
Allergens describe information associated with Products, whereas
DietaryRestrictions describe dietary constraints associated with Customers.

However, a DietaryRestriction may be related to one or more Allergens. This
relationship provides the basis for identifying potential incompatibilities
between a Customer's dietary restrictions and the allergens of the Products or
pizza configurations being ordered. The specific rules for detecting such incompatibilities are not defined in this model.

Because dietary restrictions may reveal information about a person's health, they
are recorded only with the Customer's explicit `DietaryConsent`. It is never granted
by default, only the Customer gives or withdraws it, and each decision records when
it was made. Anyone who maintains the Customer may remove restrictions, but none can
be added without this consent. Withdrawing it removes every restriction. Restrictions
recorded before the consent existed may be kept or removed, but not extended.

### 3.3 Product and Product Category

`Product` is modelled as the central concept for any item managed by LaPrizza.
A Product does not necessarily represent an item sold directly to customers;
it may participate in different business roles, such as being sellable,
stock-controlled, or used as a Pizza Component.

`ProductCategory` is modelled as an independent domain concept used to
classify and organize Products.

Each Product belongs to exactly one ProductCategory, while a ProductCategory
may classify multiple Products and may exist without having any Products
associated with it.

ProductCategory is represented independently rather than as a fixed
enumeration or free-text attribute. This allows categories to be created,
modified, and used by Products without requiring changes to the Product model.

Product categories represent business classifications and do not define
different Product subtypes. Products belonging to different categories
therefore remain instances of the same fundamental Product concept.

A ProductCategory may be marked as a category for predefined pizzas. The mark
does not create a Product subtype: it only states which categories may
classify PredefinedPizzas, so that a pizza cannot be classified, for example,
as a beverage or a dessert. Other Products may use any category, including one
marked for predefined pizzas.

A Product may have a picture shown in the catalogue. The picture is
presentation information, not a business rule: it is stored apart from the
Product aggregate (one image per Product, replaced or removed by the
Manager) and does not take part in any domain invariant.

### 3.4 Product and Allergen

`Allergen` is modelled as an independent domain concept representing
allergenic information that may be associated with Products.

A Product may be associated with zero or multiple Allergens, and the same
Allergen may be associated with multiple Products. An Allergen may also exist
in the allergen catalogue without currently being associated with any Product.

Allergen is represented independently rather than as free-text information
inside Product. This provides a consistent allergen catalogue and allows the
same allergen information to be reused across different Products.

The relationship between Product and Allergen is also the basis for
determining the allergen information of pizzas. Since a Pizza Configuration
is composed of Products designated as Pizza Components, its allergen
information can be derived from the Allergens associated with its selected
components.

Allergen remains conceptually separate from `DietaryRestriction`.
Allergens describe information associated with Products, whereas Dietary
Restrictions describe dietary constraints associated with Customers. A
DietaryRestriction may nevertheless reference the Allergens it relates to, as
described in Section 3.2.

### 3.5 Product Capabilities

`Product` is modelled as the central domain concept for items managed by
LaPrizza. A Product may be sellable, stock-controlled, designated as a
`PizzaComponent`, represent a PredefinedPizza, or combine these capabilities.

A Product explicitly records whether it is designated as sellable. Every Product must be designated as sellable, as a `PizzaComponent`, or both. A sellable
Product sold directly with its own price has `SellingInformation`. A
PredefinedPizza is also a sellable Product, but its price is derived from its
default configuration for the selected PizzaSize rather than from
SellingInformation.

A stock-controlled Product has `StockInformation`, which represents its
current stock state. Stock control is independent of the Product's business designations. Any Product may be stock-controlled or not, regardless of whether it is sellable, a `PizzaComponent`, or both.

A Product designated as a PizzaComponent must be associated with exactly one
`PizzaComponentType` and may have size-dependent configuration information
through `ComponentSizeConfiguration`.

A Product representing a PredefinedPizza has a default `PizzaConfiguration`
defining its predefined composition. Its price is determined from the
PizzaComponents of that configuration for the selected PizzaSize.

A Product may be deactivated when it should no longer be actively used.
Inactive Products are preserved so that historically relevant information,
such as existing Orders, remains consistent, but they cannot be used in new
business operations, such as new Orders or default pizza configurations.

These capabilities may coexist while the Product retains the same domain
identity.

Products used in food preparation may be obtained through internal production
or purchased from external suppliers. This distinction determines whether
missing quantities must be produced from other materials or replenished through
purchasing. A Product obtained through internal production may have a `Recipe`
describing the Products and quantities required to produce it. A purchased
Product can instead be replenished as a whole when its stock is insufficient.

A Product's `ProductionMode` records whether it is produced internally
(`INTERNAL`) or purchased externally (`PURCHASED`). This information is relevant
to Products whose material requirements must be calculated and does not change
their commercial capabilities. A Product can be sold directly, used as a
PizzaComponent, and controlled in stock while retaining the same identity.

### 3.6 Pizza Component and Pizza Component Type

`PizzaComponent` is a business designation applied to a `Product` that can
participate in the composition of a pizza. The Product retains its identity
when designated as a PizzaComponent.

Every Product designated as a PizzaComponent must be associated with exactly
one `PizzaComponentType`. A PizzaComponentType may classify multiple Products
designated as PizzaComponents and may exist without any Product currently
assigned to it.

`PizzaComponentType` is modelled as an independent domain concept rather than
as a fixed enumeration. This allows component types to be created and managed
as part of the business domain without requiring changes to the Product model.

In addition to classifying PizzaComponents, a PizzaComponentType defines rules
that constrain how components of that type may participate in a
`PizzaConfiguration`. These rules include the component type's assembly order
and its allowed cardinality within a pizza configuration.

This separation keeps the identity of the Product independent from its
designation as a PizzaComponent while centralizing configuration rules that
apply to all PizzaComponents of the same type.

### 3.7 Pizza Size

`PizzaSize` represents a size in which pizzas may be offered and is modelled
as an independent domain concept rather than as a fixed enumeration or a
simple attribute of a pizza.

PizzaSize is kept independent from `PizzaComponentType`. A size describes the
pizza being configured, while a component type describes the role of a
PizzaComponent within that pizza.

The selected PizzaSize influences size-dependent information of Products
designated as PizzaComponents. This information is represented by
`ComponentSizeConfiguration`, which relates a specific Product designated as a
PizzaComponent to a specific PizzaSize.

A PizzaSize may therefore be supported by multiple PizzaComponents, and a
PizzaComponent may support multiple PizzaSizes, with the applicable price and
stock consumption defined for each supported combination.

Modelling PizzaSize independently allows the available sizes to be managed
without introducing size-specific Product variants or embedding a fixed set
of sizes into the domain model.

### 3.8 Component Size Configuration

`ComponentSizeConfiguration` represents the size-dependent configuration of a
Product designated as a `PizzaComponent`.

Each ComponentSizeConfiguration belongs to exactly one Product designated as a
PizzaComponent and references exactly one `PizzaSize`. It defines the
information that applies specifically to that combination, including the
component price and the number of stock units consumed when the component is
used in a pizza of that size.

A PizzaComponent may have configurations for multiple PizzaSizes, and a
PizzaSize may be referenced by configurations belonging to multiple
PizzaComponents.

ComponentSizeConfiguration is modelled as an explicit domain concept because
the relationship between a PizzaComponent and PizzaSize carries business
information and is subject to domain rules.

The existence of a ComponentSizeConfiguration also determines whether a
PizzaComponent has the required size-dependent information for a particular
PizzaSize. This allows the domain to determine pricing and stock consumption
without embedding size-specific values directly in Product or PizzaSize.

#### Example

The following example illustrates how the same PizzaComponent may have
different size-dependent configurations:

```text
Product: "Mozzarella"
└── PizzaComponent
    ├── Small
    │   └── ComponentSizeConfiguration
    │       ├── price: €0.80
    │       └── stock units: 1
    │
    ├── Medium
    │   └── ComponentSizeConfiguration
    │       ├── price: €1.20
    │       └── stock units: 2
    │
    └── Large
        └── ComponentSizeConfiguration
            ├── price: €1.60
            └── stock units: 3
```

### 3.9 Pizza Configuration

`PizzaConfiguration` represents the composition of a pizza as a selection of
Products designated as `PizzaComponents`.

An order-specific PizzaConfiguration combines exactly one `PizzaSize` with its
selected PizzaComponents. The default configuration of a PredefinedPizza
defines only its predefined set of PizzaComponents and is not bound to a
particular PizzaSize (see Section 3.10).

The applicable `ComponentSizeConfigurations` provide the size-dependent
information of the selected PizzaComponents, including their prices and stock
consumption.

The price of a PizzaConfiguration is derived from the prices of its effective
set of PizzaComponents for the selected PizzaSize. Allergen information is
similarly derived from the Allergens associated with those PizzaComponents.

PizzaConfiguration is kept separate from `Product`. A configuration describes
the composition of a particular pizza, whereas Product represents an item
managed in the LaPrizza catalogue. This allows different pizza configurations
to reuse the same Products without creating new catalogue Products.

### 3.10 Predefined Pizza

`PredefinedPizza` is a business designation applied to a sellable `Product`
that has a predefined pizza composition.

A Product designated as a PredefinedPizza retains its Product identity and has
one default `PizzaConfiguration`, which defines its predefined composition.

The default configuration defines only the predefined set of PizzaComponents
and is not bound to a particular PizzaSize. A PredefinedPizza may be offered
in every PizzaSize for which all PizzaComponents of its default configuration
have a ComponentSizeConfiguration; its price for each size is derived from
those configurations.

Availability is determined per PizzaSize from the component configurations and
stock state applicable to the PizzaComponents of the default configuration.
Temporary unavailability does not remove the PredefinedPizza from the
catalogue.

The default PizzaConfiguration may also act as the starting composition for
customer customization. The resulting order-specific PizzaConfiguration is
independent from the predefined configuration.

#### **Example**

The following example illustrates how a PredefinedPizza may be represented
using the concepts described above:

```text
Product: "Margherita"
└── default PizzaConfiguration
    ├── Base Dough
    ├── Tomato Sauce
    └── Mozzarella

Offered sizes (derived from ComponentSizeConfigurations):
    Small  ........ €2.60
    Medium ........ €3.50
    Large  ........ €4.40
```

### 3.11 Personalized Pizza

A personalized pizza is modelled as an order-specific `PizzaConfiguration`
rather than as an independent domain object or a new catalogue `Product`.

A customer may create a personalized pizza by defining a PizzaConfiguration
for a particular order. The configuration identifies the selected PizzaSize
and the effective set of PizzaComponents.

A personalized PizzaConfiguration may originate from a `PredefinedPizza`. In
that case, the predefined pizza's default configuration acts as the starting
point and the customer may customize it according to the applicable domain
rules. However, a PizzaConfiguration is not required to originate from a
PredefinedPizza and may also represent a pizza configured independently.

When a PizzaConfiguration originates from a PredefinedPizza, it may retain a
reference to that PredefinedPizza while preserving its own effective
configuration. Changes made by the customer do not modify the default
configuration of the PredefinedPizza.

Every order-specific PizzaConfiguration must satisfy the applicable domain
rules, including PizzaComponentType cardinality constraints and the existence
of the required ComponentSizeConfigurations for the selected PizzaSize.

The effective configuration is preserved in the ordering context so that
subsequent changes to Products, PredefinedPizzas, or their default
configurations do not alter what was originally ordered.

`PersonalizedPizza` is therefore treated as a business term describing an
order-specific PizzaConfiguration rather than as a separate domain object
with its own identity and lifecycle.

#### Example

A personalized pizza may either originate from a PredefinedPizza or be
configured independently:

```text
PredefinedPizza                     Build from scratch
"Margherita"                               │
     │                                     │
     │ customize                           │ configure
     ▼                                     ▼
PizzaConfiguration                  PizzaConfiguration
├── Large                           ├── Large
├── Base Dough                      ├── Base Dough
├── Tomato Sauce                    ├── Tomato Sauce
└── Pepperoni                       ├── Mozzarella
                                    └── Pepperoni
          │                              │
          └──────────────┬───────────────┘
                         ▼
                     OrderItem
```

### 3.12 Product and Selling Information

`SellingInformation` represents the selling information of a `Product` whose
selling price is defined directly.

SellingInformation contains the price at which that Product is offered to
customers and belongs to the Product without having an independent identity or
lifecycle.

When a directly sold Product is also stock-controlled, its SellingInformation
also defines the number of `StockUnits` consumed each time one unit of that
Product is sold (for example, one bottle of water may consume one stock unit).
This mirrors the role of `ComponentSizeConfiguration` for PizzaComponents and
provides the stock-consumption rule used both for operational stock
consumption and for material planning of directly sold Products. When the
Product is not stock-controlled, no stock consumption is defined. While the
consumption of a stock-controlled Product is not yet defined, calculations that
depend on it report it as missing information instead of assuming a value.

The price of a pizza is determined from the PizzaComponents of its effective
`PizzaConfiguration` for the selected `PizzaSize`. Therefore, pizza pricing is
derived from the applicable `ComponentSizeConfigurations` rather than from a
fixed Product price.

### 3.13 Product and Stock Information

`StockInformation` represents the stock state of a `Product` whose available
quantity is controlled by LaPrizza.

A Product whose stock is not controlled by LaPrizza has no StockInformation,
while a stock-controlled Product must have exactly one StockInformation
associated with it.

Each StockInformation belongs to exactly one Product and maintains its
currently available quantity in abstract `StockUnits`.

StockUnits are interpreted in the context of the corresponding Product rather
than as physical measurement units. The domain therefore does not require
conversions between physical units.

To make those quantities readable, every Product that is not a
PredefinedPizza states the `MeasurementUnit` in which its stock units are
counted: unit, gram or millilitre (for example, 50 stock units of Mozzarella
in grams). The list is fixed; grams and millilitres avoid fractions (1 kg is
1000 g), so larger measures are not offered. Quantities remain whole
numbers and no conversion is made between measures, so the measure does not
affect stock rules, recipes, supplier offers or planning. A PredefinedPizza has
no stock of its own and therefore no measure.

Stock replenishment increases the available quantity, while the sale or
operational use of a Product may decrease it.

For Products designated as PizzaComponents, the amount of stock consumed when
the component is used in a pizza is determined by the applicable
`ComponentSizeConfiguration` for the selected PizzaSize.

StockInformation belongs to the Product Aggregate and represents the stock
state applicable to a stock-controlled Product.

### 3.14 Customer and Order

`Order` represents a request for products placed within the LaPrizza business
process and is modelled as a domain concept with its own identity and
lifecycle.

An Order is placed by a client, who may be an identified Customer or a guest
without an account. A Customer may place multiple Orders over time, and their
Orders are associated with them. A guest Order is associated only with a
protected, order-specific access reference that lets the guest consult that
Order later; it is not associated with any person.

The association between an Order and its client is not used to represent the
contents of the order, and it never holds personal data such as names,
contacts or dietary profiles. The products and pizza configurations actually
requested are represented by the `OrderItems` belonging to the Order.

Customer and Order have independent lifecycles. Customer information may
change over time without changing the business information that must be
preserved for an Order that has already been placed.

This separation allows Orders to maintain their own operational history while
still providing a relationship to the Customer when applicable.

### 3.15 Order and Order Item

`OrderItem` represents an individual item requested as part of an `Order`.
An Order exists only once the client's submission has been accepted: the
accepted submission is the confirmation of the Order, and no staff approval is
required. While the client is still composing it, the intended order is a draft
kept by the client and may be priced through an `OrderQuote`, which creates no
Order. A confirmed Order therefore always contains at least one OrderItem, and
its confirmation time is the moment its submission was accepted.

Each OrderItem represents either a sellable `Product` or an order-specific
`PizzaConfiguration`. This distinction allows regular catalogue Products and
personalized pizzas to participate in the same Order without treating a
personalized pizza as a new catalogue Product. During Sprint 3, orders contain
pizzas only, predefined or personalized.

An OrderItem preserves the information required to represent what was
effectively ordered. For a pizza, this is an order-time snapshot of its
effective PizzaConfiguration: the selected PizzaSize, its components with their
component types and stock units for that size, their prices and allergens, and
the dough units used by the preparation timing rules. The effective
configuration is preserved rather than relying only on the current
configuration of the originating PredefinedPizza.

Each OrderItem also preserves the quantity and the unit price applicable when
it was ordered, so that later changes to catalogue prices or
ComponentSizeConfigurations do not alter the price of existing Orders.

OrderItem has no independent lifecycle outside its Order. It is created as part
of the Order, and the Order is responsible for maintaining the consistency of
its collection of OrderItems.

An Order is fulfilled either at a table or otherwise. A table Order carries a
`DeliveryMarker`: the code (M01 to M99) placed on the table to which it must
be delivered. The marker is not a permanent table identifier: a
`DeliveryMarkerAssignment` reserves it for one Order while that Order is
incomplete, and a later Order may use the same code only through a new
assignment. Each Order is its own table-service group, so Orders are never
merged because their marker codes match.

Changes made later to catalogue Products, PredefinedPizzas, or their default
configurations do not alter the meaning of an OrderItem belonging to an
already placed Order.

### 3.16 Order and Pizza Progress

`Order` and the pizzas it contains have distinct operational lifecycles and
their progress is therefore represented separately.

Each pizza of an Order is a `PizzaWorkItem`: one OrderItem with a quantity of
three pizzas produces three PizzaWorkItems, each separately identifiable. A
PizzaWorkItem records the Order and the OrderItem it belongs to, the Order's
delivery marker and confirmation time, and an acceptance sequence that records
the order in which pizzas arrived. Its progress is pending, in progress or
completed. PizzaWorkItems remain part of their Order's group after they are
completed, because the timing of completed pizzas is still needed when the
remaining work is replanned.

`OrderStatus` represents the overall operational state of the Order:
confirmed, in preparation once its first pizza starts, and ready only when
every one of its pizzas is completed. A multi-pizza Order is not ready when
only its first pizza finishes. When the Order becomes ready, its delivery
marker is released in the same operation. Serving the Order is outside the
preparation model.

OrderStatus and the progress of each PizzaWorkItem are modelled as separate
domain concepts because they describe different scopes of the ordering
process: one concerns the Order as a whole, while the other concerns each
pizza, which may be at a different stage from the others.

### 3.17 Pizza Work Item and Preparation Activity

`PreparationActivity` represents a unit of operational work required to
prepare a pizza of an `Order`.

The pizza and its preparation work are modelled as separate concepts because
they have different responsibilities. A PizzaWorkItem represents a pizza that
the client ordered and that must be prepared, while a PreparationActivity
represents work that must be performed by the restaurant. Each pizza requires
two activities: assembly, followed by cooking.

PreparationActivity is modelled as an independent Aggregate Root that
references the PizzaWorkItem it prepares. Through it, the activity is related
to the Order and OrderItem that originated it, without referencing the
OrderItem, which is internal to the Order Aggregate.

PreparationActivities may have their own operational information, including
expected duration, dependencies on other PreparationActivities, and the type of
KitchenResource they require. Their durations are calculated from the
preparation timing rules and the order-time snapshot of the pizza, so that a
personalized pizza is prepared as it was ordered rather than according to a
later version of the catalogue.

### 3.18 Preparation Activity Dependencies

`PreparationActivity` may depend on other PreparationActivities.

Dependencies are modelled as relationships between PreparationActivities
rather than as a fixed sequence of activities. A PreparationActivity may
depend on zero or multiple other PreparationActivities and may itself be a
prerequisite for zero or multiple activities.

This dependency structure allows the preparation scheduling process to
determine execution ordering while still allowing independent activities to
be scheduled according to resource availability and other operational
constraints.

### 3.19 Preparation Activity and Kitchen Resource

`KitchenResource` represents a resource required to perform a
`PreparationActivity`: an assembly employee, who assembles one pizza at a time,
or an oven, which cooks as many pizzas at the same time as it has slots.

KitchenResources belong to the [Kitchen Configuration](kitchen-configuration.md#322-kitchen-configuration-and-spatial-layout)
in use, which defines how many of each exist and their capacity. Their
`ResourceAvailability` records the periods during which a resource, or some
slots of an oven, cannot be used.

PreparationActivity and KitchenResource are modelled as separate domain
concepts because they have independent responsibilities. A PreparationActivity
represents work that must be performed, while a KitchenResource represents
something required for the execution of that work.

Each activity requires one KitchenResource of a given type: assembly requires
an assembly employee and cooking requires an oven slot. A KitchenResource may
be required by multiple PreparationActivities over time.

The association between a PreparationActivity and a KitchenResource expresses
a resource requirement and does not, by itself, represent the actual
allocation of that resource at a particular moment.

Resource requirements are therefore kept separate from resource allocation.
A PreparationActivity identifies the type of KitchenResource required for its
execution, while the scheduling process is responsible for determining which
resource is used and when, without violating capacity and availability.

### 3.20 Food Preparation Schedule

`FoodPreparationSchedule` represents the planned execution of
`PreparationActivities` within the restaurant's preparation process.

The schedule organizes PreparationActivities over time while considering their
dependencies and the KitchenResources required for their execution.

Each `ScheduledActivity` assigns a start and an end time to one
PreparationActivity, and each `ResourceAllocation` reserves part of the capacity
of one KitchenResource during that time. The progress of the work itself
(waiting, in progress, completed) belongs to the PreparationActivity; a waiting
activity that has an assigned time is scheduled.

A schedule refers to the revision of the Kitchen Configuration and the version
of the preparation timing rules it was planned with, so that it can always be
interpreted and is not applied to a different layout without replanning.

FoodPreparationSchedule is modelled separately from `Order` and
`PreparationActivity`. An Order describes what must be fulfilled, a
PreparationActivity describes the work required for that fulfilment, and the
FoodPreparationSchedule describes how and when that work is planned for
execution.

A FoodPreparationSchedule may include PreparationActivities associated with
different Orders. This allows preparation work to be planned globally rather
than independently for each Order.

The FoodPreparationSchedule coordinates PreparationActivities and
KitchenResources without changing the contents of the Orders or the
preparation requirements that originated those activities.

A schedule is calculated from a `PlanningInputSnapshot`: an immutable record,
captured at one moment, of the complete Order groups to plan, the Kitchen
Configuration revision and its KitchenResources, their ResourceAvailability and
the preparation timing rules. Every pizza of each selected group is included,
also those already completed or in progress, because their times still count
for the group. The snapshot fixes the plan origin from which every planned time
is measured, and records whether each group is operational or simulated.
Calculating a schedule from the same snapshot always uses the same facts, so
different scheduling methods can be compared, and capturing a snapshot never
changes Orders, PreparationActivities or stock.

A schedule is evaluated for each Order group through its `TableReadiness`: the
moments at which the first and the last pizza of the group finish cooking, the
waiting time from the Order's confirmation until the last pizza is ready, and
the readiness gap between the first and the last pizza. A group with a single
pizza has no gap. Serving and delivery are outside this measure. Between two
schedules, the one with the smaller total waiting time over all groups is
preferred, and the total readiness gap decides only when the total waiting
times are equal. Each group counts equally.

---

### 3.21 Recipe and Recipe Item

A Product produced internally may require several other Products for 
its preparation. These requirements are described by a `Recipe`, which 
defines the composition needed to produce the Product.

Each Recipe contains one or more `RecipeItem` entries. A RecipeItem identifies 
a Product required for production and specifies the quantity needed. The same 
Product may be used as an ingredient in the Recipes of several different Products.

Recipes may involve multiple levels of production. For example, preparing a 
pizza may require dough that is itself produced from flour and other ingredients.

A Recipe describes the materials required for production, whereas a `PizzaConfiguration` 
describes the components that make up a pizza. Both may contribute to material calculations, 
but the same material requirement must not be counted twice.

Recipes must reference existing Products and define valid ingredient quantities. Circular 
dependencies between Recipes or incomplete production definitions prevent the calculation 
of valid material requirements.

---

## 4. Business Rules and Constraints

The domain model defines a set of business rules and constraints that govern
how domain state may be created or modified. These rules complement the
structural relationships described in the previous section by defining the
conditions under which domain state and its changes are considered valid.

Some rules and constraints originate directly from the business requirements,
while others result from modelling decisions made to preserve domain
consistency.

### 4.1 Product Consistency

Every Product must be designated as sellable, as a `PizzaComponent`, or both. 
A Product cannot exist without either designation, even when stock control is enabled. 
Stock control is independent of these designations and may be enabled or disabled for any valid Product.

A Product cannot be designated as a PizzaComponent without assigning a valid
PizzaComponentType.

Removing the PizzaComponent designation from a Product must not leave
pizza-specific configurations or catalogue definitions that still depend on
that designation.

Enabling stock control for a Product requires the creation of a valid stock
state. Conversely, disabling stock control must not leave active stock
operations associated with that Product.

A sellable Product that is not a PredefinedPizza must have
SellingInformation. When that Product is stock-controlled, its
SellingInformation must define a positive integer number of StockUnits
consumed per unit sold; when it is not stock-controlled, no stock consumption
is defined.

An inactive Product cannot be added to new Orders or included in new default
pizza configurations, but it is preserved in the business information that
already references it.

Changes to Product capabilities must therefore preserve the consistency of
the domain concepts that depend on those capabilities.

### 4.2 Pizza Component Type Rules

The minimum cardinality defined by a PizzaComponentType cannot be negative.

When a maximum cardinality is defined, it cannot be smaller than the minimum
cardinality.

The assembly order of PizzaComponentTypes must provide an unambiguous ordering
for the types participating in pizza assembly.

A PizzaComponentType cannot be removed when doing so would leave existing
domain objects with an invalid reference to that type.

### 4.3 Component Size Configuration Rules

Only one ComponentSizeConfiguration may exist for the same combination of
PizzaComponent and PizzaSize.

A ComponentSizeConfiguration cannot be created for a Product that is not
currently designated as a PizzaComponent.

The configured price cannot be negative. When the Product is stock-controlled,
stock consumption must be represented by a non-negative integer number of
StockUnits; when it is not, no stock consumption is defined.

Changes to a ComponentSizeConfiguration must not retroactively modify
information already preserved by existing Orders.

### 4.4 Pizza Configuration Validity

A PizzaConfiguration is valid only when all of its selected components satisfy
the cardinality constraints established by their PizzaComponentTypes.

Every selected PizzaComponent must have a ComponentSizeConfiguration for the
selected PizzaSize.

Changing the PizzaSize requires the complete PizzaConfiguration to be
validated again, since the selected components may not be configured for the
new size.

The price of a PizzaConfiguration must be calculated from the prices defined by
the applicable ComponentSizeConfigurations for its complete effective set of
PizzaComponents.

Whenever components are added, removed, or replaced, the price must be
recalculated from the resulting effective configuration.

Allergen information must also be derived from the effective configuration and
remain consistent with the PizzaComponents that compose it.

### 4.5 Predefined Pizza Consistency

A PredefinedPizza must be represented by a sellable Product.

A PredefinedPizza must belong to a ProductCategory marked for predefined
pizzas. A category cannot lose that mark while it still classifies
PredefinedPizzas.

The default configuration of a PredefinedPizza must satisfy the cardinality
constraints established by the PizzaComponentTypes of its components.

Only active Products currently designated as PizzaComponents may be included
in a default configuration.

The same PizzaComponent cannot occur more than once in a PredefinedPizza's
default configuration.

A PizzaSize can only be offered for a PredefinedPizza when every PizzaComponent
in its default configuration has a ComponentSizeConfiguration for that size
and every stock-controlled PizzaComponent has sufficient StockUnits to cover
the stock consumption defined by that configuration.

PizzaComponents that are not stock-controlled are considered available for
this purpose.

Temporary unavailability of one or more PizzaSizes does not remove the
PredefinedPizza from the catalogue. The affected sizes remain unavailable
until their availability conditions are satisfied again.

Customizing a PredefinedPizza must create an independent order-specific
PizzaConfiguration and must never mutate its default configuration.

Changes to a PredefinedPizza must not retroactively alter configurations
already preserved by existing Orders.

### 4.6 Stock Consistency

Stock quantity can never be negative.

Stock cannot be modified through arbitrary quantity replacement during normal
domain operations. Stock changes occur through explicit replenishment and
consumption operations.

A replenishment must increase stock by a positive integer number of
StockUnits, while a consumption must decrease it by a positive integer number
of StockUnits.

A consumption operation must be rejected when insufficient stock is
available.

Stock operations cannot be performed for Products that are not
stock-controlled.

For stock-controlled PizzaComponents, consumption must use the number of
StockUnits defined by the ComponentSizeConfiguration applicable to the
effective PizzaSize.

When determining the availability of a PizzaComponent for a particular
PizzaSize, a stock-controlled component is available only when its current
StockUnits are greater than or equal to the `stockUnitsConsumed` defined by the
applicable ComponentSizeConfiguration.

PizzaComponents that are not stock-controlled do not impose a stock constraint
on pizza availability.

These stock conditions describe whether the catalogue offers a pizza in a
size. Accepting an Order does not check or change stock: the scheduling and
demonstration scenarios assume sufficient ingredients, and the stock consumed
by actual Orders is withdrawn only by the explicit confirmation of an
operational BOM calculation (4.15).

### 4.7 Order Consistency

An Order is created only when a valid client submission is accepted, and it
must contain at least one OrderItem. A quote or a draft never creates an
Order, reserves a delivery marker, or changes stock.

Only Products that are sellable and active when the Order is placed may be
ordered. During Sprint 3, only predefined or personalized pizzas are accepted.
An order-specific PizzaConfiguration must satisfy the rules of 4.4, every
component must be active and configured for the selected PizzaSize, and its
dough must have a positive number of units in that size.

The confirmation time of an Order never changes. Repeating the same
submission returns the Order already accepted instead of creating another one.

A delivery marker has the form M followed by two digits from 01 to 99. A
marker assigned to an incomplete Order cannot be assigned to another Order,
even when two submissions use it at the same time. It is released only when
every pizza of its Order is completed, or by a Manager with a reason.

Once an Order establishes the business record of what was ordered, subsequent
catalogue changes must not alter that historical information.

Order and PizzaWorkItem status changes must occur through valid domain
transitions rather than arbitrary status replacement: an Order progresses from
confirmed to in preparation to ready, and a PizzaWorkItem from pending to in
progress to completed.

### 4.8 Preparation Dependency Rules

A PreparationActivity cannot depend directly or indirectly on itself.

The dependency graph between PreparationActivities must therefore remain
acyclic whenever dependencies are added or modified.

A PreparationActivity cannot begin until all of its prerequisite activities
have been completed.

Activities without dependency relationships may progress independently,
subject to their resource constraints.

### 4.9 Kitchen Resource Rules

A PreparationActivity cannot execute unless a KitchenResource of the required
type is available with sufficient capacity.

An assembly employee handles one pizza at a time, and an oven cooks at most as
many pizzas at the same time as it has available slots. Concurrent resource
allocations cannot exceed these capacities, and no resource may be allocated
during a period in which it is unavailable.

Once started, an activity runs to completion on the same resource.

Resource allocation must not modify the preparation requirements associated
with the activity.

### 4.10 Scheduling Validity

A FoodPreparationSchedule is valid only when both preparation dependencies
and KitchenResource constraints are satisfied.

An activity cannot be scheduled to begin before its prerequisite activities
can be completed.

Activities competing for insufficient KitchenResource capacity cannot be
scheduled for conflicting execution periods.

Rescheduling may change execution times and resource allocations but must
preserve all dependency and resource invariants.

Assembly cannot be scheduled before the Order of the pizza is confirmed, nor
before the plan origin unless it has already been recorded. Recorded execution
is kept as it happened and is never moved by a schedule.

Activity durations are calculated from the preparation timing rules and the
order-time snapshot of each pizza; no scheduling method may shorten them.

The TableReadiness of a group always covers all its pizzas, and its waiting time
is measured from the Order's original confirmation time, which replanning never
resets. Groups are distinguished by their Order, never by their delivery marker.

A schedule that includes a simulated group is itself a simulation and cannot
be applied to operational work.

### 4.11 Production Mode and Recipe Consistency

A Product that is classified as internally produced must have sufficient
composition information to calculate the materials needed for its production
whenever it is used in BOM expansion.

RecipeItem quantities must be valid positive quantities in the abstract stock
unit system used for the corresponding Product. Every referenced ingredient
must identify an existing Product. Nested recipes must not contain cycles;
missing or incomplete definitions must produce an explicit error rather than
an apparently complete calculation. Only internally produced Products may own
a Recipe, a Product cannot be an ingredient of its own Recipe, and predefined
pizzas have neither a ProductionMode nor a Recipe, because their composition is
already described by their default PizzaConfiguration.

Only pizzas have a Bill of Materials, defined through their Pizza Components
(clarified by the teaching staff in the course forum). A Recipe therefore
describes the composition of an internally produced aggregate used in pizzas
(for example, a dough), which is expanded recursively when material requirements
are calculated: only a Product designated as a Pizza Component may own a Recipe,
and every RecipeItem must reference a Pizza Component (a raw material or
another aggregate). Directly sold Products may still have a ProductionMode,
so that planning knows they are purchased, but never a Recipe. A Pizza
Component used as a recipe ingredient cannot stop being a Pizza Component
until it is removed from those recipes.

---

## 5. Modelling Decisions

The team adopted Domain-Driven Design (DDD) to promote high cohesion, low coupling, clear responsibilities, and domain consistency. By encapsulating business rules within well-defined Aggregates, this approach aims to improve maintainability, testability, and extensibility.

The main trade-off is increased modelling and implementation complexity. Strong Aggregate boundaries improve encapsulation and consistency but limit direct access between domain objects. Operations involving multiple Aggregates may therefore require additional coordination, potentially increasing development effort and affecting performance.

The team chose to prioritize domain consistency, modularity, and maintainability over simpler object relationships and unrestricted access. This led to distinguishing Entities from Value Objects, identifying Aggregate Roots, and defining explicit Aggregate boundaries.

The following sections justify these decisions, which reflect the team's design choices rather than structures imposed by the requirements.

### 5.1 Entities and Value Objects

The team distinguishes Entities from Value Objects according to whether domain
identity is relevant throughout the object's lifecycle.

An Entity remains the same domain object even when its attributes change.
A Value Object has no independent domain identity and is defined by the values
that compose it.

#### Entities

| Entity | DDD Rationale |
|---|---|
| `Customer` | The same Customer must remain identifiable while its personal and business information changes over time. |
| `Product` | The same Product must remain identifiable while its attributes, classification, capabilities, and associations change. |
| `ProductCategory` | A category must remain identifiable while its descriptive information or associated Products change. |
| `Allergen` | An allergen must remain identifiable independently of changes to its descriptive information or Product associations. |
| `PizzaComponentType` | The same component type must remain identifiable while its cardinality or assembly rules change. |
| `PizzaSize` | The same pizza size must remain identifiable while its descriptive or configuration information changes. |
| `Order` | Its identity distinguishes a specific business transaction throughout its lifecycle. |
| `OrderItem` | Its identity distinguishes a particular item within an Order, even when other OrderItems have equivalent contents. |
| `PizzaWorkItem` | Its identity distinguishes each pizza to prepare, even when several pizzas of an Order are identical. |
| `DeliveryMarkerAssignment` | Its identity distinguishes each reservation of a marker code for an Order, so that reusing the code never merges Orders or their history. |
| `PreparationActivity` | Its identity is required to distinguish a particular unit of work and to reference it from dependencies and scheduling. |
| `FoodPreparationSchedule` | Its identity distinguishes a particular scheduling plan while that plan evolves over time. |
| `PlanningInputSnapshot` | Its identity lets saved schedules, comparisons and reports refer to exactly the inputs they were calculated from. |

#### Identity of each Entity

The identity of an Entity is chosen by the domain and agreed with LaPrizza ([ADR-0024](../architecture/adr/0024-domain-identities.md)). When the business has a meaningful identifier it is used; otherwise the identifier has no meaning of its own. A rename never changes an identity, and personal data is never used as one.

| Entity | Identity | Example |
|---|---|---|
| `Allergen` | Business code; the EU code for the 14 EU allergens, in any language | `GLUTEN`, `TREE_NUTS` |
| `PizzaSize` | Business code | `MEDIUM` |
| `ProductCategory` | Business code | `BEVERAGES` |
| `PizzaComponentType` | Business code | `BASE_DOUGH` |
| `Customer` | Customer number | `CUS-000001` |
| `Order` | Order number | `ORD-000123` |
| `OrderItem` | Line number within its Order | `1` |
| `PizzaWorkItem` | Order number and position of the pizza in the Order | `ORD-000123-02` |
| `PlanningInputSnapshot` | Identifier without business meaning, with a fixed prefix | `PIS-3f6c1a52-8d1e-4b7a-9c20-5e8f0d4b7a11` |
| `Product`, `DeliveryMarkerAssignment` | Identifier without business meaning | — |

KitchenResources and the other concepts of the kitchen are identified as
described in the [Kitchen Configuration](kitchen-configuration.md#identity-of-each-entity) model.

Business codes are fixed when the concept is created (obtained from the name unless given) and never change afterwards.

#### Value Objects

| Value Object | DDD Rationale |
|---|---|
| `Address` | Two addresses containing the same relevant values are considered equivalent; no independent identity is required. |
| `MarketingConsent` | Its meaning is determined by the consent information it contains and it exists as part of a Customer's state. |
| `DietaryConsent` | Its meaning is determined by the Customer's decision on recording dietary restrictions and its date; it exists as part of a Customer's state. |
| `DietaryRestriction` | Its meaning is determined by the dietary constraint it represents; no independent identity is currently required. |
| `SellingInformation` | Its meaning is determined by the price and, for stock-controlled Products, the stock units consumed per sale of its associated Product; it has no identity independently from that Product. |
| `ComponentSizeConfiguration` | Its meaning is determined by the PizzaComponent and PizzaSize combination together with its configuration values; no separate identity is required. |
| `PizzaConfiguration` | Its meaning is determined by its selected PizzaComponents and, for order-specific configurations, its PizzaSize, rather than by an independent identity. Within an Order it is kept as an order-time snapshot with the component details, prices, allergens and dough units. |
| `StockInformation` | Its meaning is determined by the stock state of its associated Product and it has no identity independently from that Product. |
| `StockUnits` | Its meaning is determined entirely by its numeric quantity in the context of a Product. |
| `ProductionMode` | The classification `INTERNAL` or `PURCHASED` is defined by its value rather than an independent identity. |
| `Recipe` | Its meaning is determined by the composition belonging to a Product. |
| `RecipeItem` | Its meaning is determined by its referenced ingredient Product and required quantity within a Recipe. |
| `ScheduledActivity` | Its meaning is determined by the PreparationActivity and the time assigned to it. |
| `ResourceAllocation` | Its meaning is determined by the KitchenResource and the capacity reserved. |
| `TableReadiness` | Its meaning is determined by the Order group and the readiness times and measures calculated for it in one schedule. |
| `OrderStatus` | Its meaning is determined entirely by the lifecycle state it represents. |
| `ClientReference` | Its meaning is determined by the Customer, or by the protected guest access reference, that submitted an Order. |
| `Fulfilment` | Its meaning is determined by whether the Order is delivered to a table and, if so, its DeliveryMarker. |
| `DeliveryMarker` | Its meaning is determined entirely by its code (M01 to M99). |

### 5.2 Aggregate Boundaries and Aggregate Roots

The team defined Aggregate boundaries according to the business invariants
that must remain consistent within a single domain operation.

Each Aggregate is accessed through an Aggregate Root. Entities and Value
Objects that belong to an Aggregate are modified through its root, while
concepts with independent lifecycles belong to separate Aggregates and are
referenced when necessary.

#### **Customer Aggregate**

`Customer` is an Aggregate Root responsible for the consistency of
customer-specific business information.

Value Objects such as `Address`, `MarketingConsent`, `DietaryConsent`, and
`DietaryRestriction` belong to the Customer Aggregate and are managed through
the Customer.

The following diagram shows the Customer Aggregate.

![Customer Profile domain model](diagrams/svg/customer-profile.svg)

[PlantUML source](diagrams/puml/customer-profile.puml)

#### **Product Category Aggregate**

`ProductCategory` is an Aggregate Root with an independent lifecycle.

Products reference a ProductCategory, but the category does not belong to any
individual Product Aggregate. This allows the same category to classify
multiple Products without sharing ownership between Aggregates.

#### **Allergen Aggregate**

`Allergen` is an Aggregate Root because allergens are independently managed
and may be associated with multiple Products.

Products reference Allergens without owning them, allowing each Allergen to
maintain an independent lifecycle.

#### **Pizza Component Type Aggregate**

`PizzaComponentType` is an Aggregate Root responsible for its own
configuration rules, including cardinality and assembly-order information.

Products acting as PizzaComponents reference a PizzaComponentType rather than
owning it, allowing the same type and its rules to apply to multiple
PizzaComponents.

#### **Pizza Size Aggregate**

`PizzaSize` is an Aggregate Root because pizza sizes are independently managed
and may be referenced by multiple Products and PizzaConfigurations.

Other Aggregates therefore reference a PizzaSize without taking ownership of
its lifecycle.

#### **Product Aggregate**

`Product` is an Aggregate Root responsible for protecting the invariants of a
specific catalogue Product.

Product-specific state such as `SellingInformation` and `StockInformation`
belongs to this Aggregate.

When the Product is designated as a PizzaComponent, its
`ComponentSizeConfigurations` are also managed within the Product Aggregate.

When the Product represents a PredefinedPizza, its default
`PizzaConfiguration` belongs to the Product Aggregate.

A Product may also own a `Recipe` and its `RecipeItem` values when its
production composition is defined. `ProductionMode` describes whether the
Product is obtained through internal production or purchase. Ingredient
Products referenced by RecipeItems retain independent Product identities.

`ProductCategory`, `Allergen`, `PizzaComponentType`, and `PizzaSize` remain
separate Aggregates. The Product references them when required rather than
owning their lifecycles.

This boundary ensures that changes to Product capabilities and their dependent
state are performed consistently through the Product.

The following diagram shows the Product, Product Category, Allergen, Pizza Component
Type, and Pizza Size Aggregates.

![Product Catalogue and Stock domain model](diagrams/svg/product-catalogue-and-stock.svg)

[PlantUML source](diagrams/puml/product-catalogue-and-stock.puml)

#### **Order Aggregate**

`Order` is the Aggregate Root of an ordering transaction.

`OrderItem` is an Entity within the Order Aggregate rather than an independent
Aggregate Root. Its lifecycle is controlled by the Order and it cannot exist
independently from it.

An order-specific `PizzaConfiguration` belongs to its OrderItem and is
therefore also contained within the Order Aggregate, together with the
`ClientReference`, the `Fulfilment` and its `DeliveryMarker`, and the
`OrderStatus`.

The Order Aggregate is responsible for protecting rules such as containing at
least one OrderItem, accepting only valid OrderItems, preserving the effective
information that was ordered, keeping its confirmation time, and progressing
only through valid status transitions.

Customer and catalogue Products are referenced from the Order Aggregate but
retain their independent lifecycles.

#### **Pizza Work Item Aggregate**

`PizzaWorkItem` is an Aggregate Root because each pizza changes state
frequently and independently of the other pizzas of the same Order. Keeping
pizzas inside the Order would make every update of one pizza rewrite the whole
Order.

A PizzaWorkItem references its Order and the line number of the OrderItem it
comes from, and keeps a copy of the pizza's order-time snapshot. The Order
becomes ready, and its delivery marker is released, in the same operation that
completes its last PizzaWorkItem
([ADR-0026](../architecture/adr/0026-operational-write-consistency.md)).

#### **Delivery Marker Assignment Aggregate**

`DeliveryMarkerAssignment` is an Aggregate Root because the reservation of a
marker code has its own lifecycle (active, released) and must remain unique
across Orders. Released assignments are kept as history. It references the
Order it serves.

The following diagram shows the Order, Pizza Work Item and Delivery Marker
Assignment Aggregates.

![Orders domain model](diagrams/svg/orders.svg)

[PlantUML source](diagrams/puml/orders.puml)

#### **Preparation Activity Aggregate**

`PreparationActivity` is an Aggregate Root because it has its own operational
identity and lifecycle and may participate in dependencies with other
PreparationActivities.

A PreparationActivity references the `PizzaWorkItem` it prepares. Order and
PizzaWorkItem remain separate Aggregates.

Dependencies between activities are represented through references to other
PreparationActivity Aggregates rather than by placing all dependent activities
inside a single Aggregate.

The KitchenResources an activity may use belong to the Kitchen Configuration
Aggregate and are referenced by their identifier within the configuration in
use.

This avoids creating a large Aggregate containing all preparation work for an
Order or for the restaurant.

#### **Food Preparation Schedule Aggregate**

`FoodPreparationSchedule` is an Aggregate Root representing a particular
execution plan for preparation work.

The schedule owns its `ScheduledActivity` and `ResourceAllocation` values, which
reference PreparationActivities and the KitchenResources of a Kitchen
Configuration revision without owning them. This allows a schedule
to coordinate activities originating from different Orders while preserving
their independent lifecycles.

The FoodPreparationSchedule is responsible for maintaining the consistency of
its planning decisions, including respecting activity dependencies and
KitchenResource availability and capacity.

#### **Planning Input Snapshot Aggregate**

`PlanningInputSnapshot` is an Aggregate Root that keeps a copy of the planning
inputs of one moment. It references Orders, PizzaWorkItems, the Kitchen
Configuration revision and the preparation timing rules by identity and
copies the values needed to plan them, without customer names, contacts or
dietary profiles. It never changes after it is captured, so a schedule can
always be traced back to its inputs.

The following diagram shows the Preparation Activity, Food Preparation
Schedule and Planning Input Snapshot Aggregates.

![Food Preparation domain model](diagrams/svg/food-preparation.svg)

[PlantUML source](diagrams/puml/food-preparation.puml)

## 6. Assumptions

No additional assumptions were made during the development of the domain model, as the project specification and the clarifications provided through the discussion forums supplied the necessary information to define the domain concepts, relationships, and business rules.
