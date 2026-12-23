# Planning Management Domain Model

## 1. Purpose

This document describes how LaPrizza maintains forecasts and supplier scenarios,
records material calculations with their inputs and results, and confirms the stock
consumed by actual pizza orders.

This document complements the [Core Domain Model](core-domain-model.md) and continues the
numbering of its Sections 3 and 4.

### Main Representation

The forecasts and the supplier conditions are shown in the first diagram. The second
shows the recorded calculations, their captured inputs, and their results.

![Planning Management domain model: demand and supply](diagrams/svg/planning-demand-and-supply.svg)

[PlantUML source](diagrams/puml/planning-demand-and-supply.puml)

![Planning Management domain model: calculations and results](diagrams/svg/planning-calculations.svg)

[PlantUML source](diagrams/puml/planning-calculations.puml)

---

## 2. Domain Concepts

The concepts and terminology are documented in the
[Domain Glossary](glossary.md). This part of the domain includes concepts related to:

- consumption forecasts and their daily entries;
- suppliers, supplier scenarios, and supplier offers;
- stock snapshots and the other inputs captured for a calculation;
- planning executions and BOM calculations;
- material requirements, shortages, and replenishment proposals;
- the confirmation of the stock consumed by operational orders.

### Aggregates

| Aggregate root | Responsibility |
|---|---|
| Consumption Forecast | Estimates daily demand over a period. A revision keeps the identity and advances the version. |
| Supplier | Identifies a source of purchased products. |
| Supplier Scenario | Groups the supplier conditions considered together, their origin, version, and confirmation. |
| Planning Execution | Records one run of a forecast: the reference date, the captured inputs, and the planning result, with its material requirements and replenishment proposals. |
| BOM Calculation | Records the material requirements of submitted pizza orders and, when it is operational, the confirmation of the stock consumed. |

### References to other contexts

- Products and pizza sizes are referenced by identity. A confirmed consumption withdraws stock from the affected products. [Product Catalogue and Stock](core-domain-model.md#33-product-and-product-category)
- A submitted order refers to the order by identity when it exists. Simulated orders have no corresponding order. [Orders](core-domain-model.md#314-customer-and-order)

The relationships between all the contexts are shown in the
[Context Map](context-map.md).

---

## 3. Domain Relationships

### 3.23 Consumption Forecast and Forecast Entry

LaPrizza may plan the materials needed for future sales using an estimate of
how many Products customers are expected to purchase on each day. A
`ConsumptionForecast` represents this expected demand over a defined period.
It has an identifier, a descriptive name, start and end dates, and a version
that identifies the forecast information used in planning.

A ConsumptionForecast contains `ForecastEntry` values. Each ForecastEntry
records the quantity of a sellable Product expected to be consumed on a
particular date. When the Product is a pizza, the entry also identifies the
applicable `PizzaSize`, because different sizes may require different
quantities of PizzaComponents.

A forecast can include predefined pizzas and other directly sold Products.
The quantities are non-negative whole numbers. For any date, Product, and
applicable PizzaSize, there can be at most one ForecastEntry. If a combination
does not appear in the forecast, its expected consumption is zero.

ForecastEntries refer to Products and PizzaSizes already defined in the
restaurant's catalogue. The forecast does not change those Products or their
configurations. Instead, it provides the demand from which material
requirements can be calculated.

Because forecasts may be revised, a planning result must remain associated
with the version of the forecast used to calculate it. Changing a forecast
must not silently change the meaning of an earlier result.

### 3.24 Supplier, Supplier Scenario, and Supplier Offer

When LaPrizza needs to replenish purchased Products, it must know which
suppliers can provide them and under what conditions. A `Supplier` represents
an identifiable source of purchased Products. Each Supplier has a unique
identifier and may have a descriptive name.

Supplier conditions may vary between planning exercises. A
`SupplierScenario` represents a named and versioned collection of supplier
conditions that can be considered together. It contains `SupplierOffer`
values and records whether the information has been confirmed for use in
material planning.

Each SupplierOffer identifies the Supplier making the offer and the Product
being supplied. It specifies the price in euros, the number of abstract stock
units covered by that price, and the delivery lead time in calendar days.
An offer may also state a supply limit. The price per stock unit can be
calculated from the quoted price and quantity, allowing offers for the same
Product to be compared on a consistent basis.

For example, two Suppliers may offer the same ingredient at different prices
and with different delivery times. The cheaper offer is not necessarily
suitable if its delivery would occur after the ingredient is needed.
Replenishment planning therefore considers both the cost of an offer and
whether its delivery conditions can satisfy the required date.

Supplier information may be prepared manually or generated for simulation.
Offers based on simulated data are identified as such, and the supplier
conditions must be confirmed before they are treated as a confirmed planning
scenario. The SupplierScenario records the origin of its data (manually
prepared, LLM-assisted, or a real supplier quote); manually prepared and
LLM-assisted data make the scenario, and every offer in it, simulated. It also
records when and by whom each version was confirmed.

A SupplierScenario lists the Products it covers. Each `ScenarioProduct` identifies
one Product and contains its SupplierOffers. A listed Product may have no offers, which keeps it visible as having no configured supplier. Revising a
scenario produces a new version with the same identity, which must be
confirmed again; an invalid revision leaves the previous valid version in
use.

A Product may have no available SupplierOffer in a given SupplierScenario.
In that case, the restaurant cannot assume that the Product is available
for purchase. The missing offer must remain visible when determining
whether the Product's material requirements can be satisfied.

### 3.25 Planning Execution, BOM Calculation, and Captured Inputs

To determine the materials needed for production and future sales, LaPrizza
must evaluate demand against the stock available at a particular point in
time. Two kinds of calculation are recorded, each with its own identity and the
moment at which it was calculated:

- a `PlanningExecution` evaluates the daily demand of a `ConsumptionForecast`,
  from a planning reference date, and may consider the purchasing conditions of a
  confirmed `SupplierScenario`;
- a `BomCalculation` evaluates one or more submitted pizza orders. Each
  `SubmittedOrder` has an identifier and contains `SubmittedOrderItems` with the
  pizza, its PizzaSize, and the quantity. Its mode states whether the orders are
  simulated or operational. An operational calculation evaluates actual
  `Orders`, identified by their order number, and its items are taken from the
  order-time snapshot of their pizzas, so personalized pizzas are included.

Both capture the inputs they use and keep them unchanged. The
`PlanningInputs` of a PlanningExecution record the version of the forecast, the
version of the supplier scenario when one is used, and the version identifying
the BOM definitions (pizza default configurations, ComponentSizeConfigurations,
Recipes, and production modes) at the time of the calculation. The `BomInputs` of
a BomCalculation record the version of the BOM definitions.

Both inputs include a `StockSnapshot` representing the stock position used as the
starting point. The snapshot records when the stock was captured and contains
`StockSnapshotItem` values, each identifying a Product and its available
quantity. Each calculation holds its own copy of the snapshot.

The stock snapshot is different from the Product's current
`StockInformation`. StockInformation describes the operational stock state,
whereas the snapshot preserves the quantities against which a particular
calculation is performed. Material planning can reduce hypothetical balances
or account for planned deliveries without changing the restaurant's actual
stock.

When daily forecasts are used, the calculation carries hypothetical stock
balances and planned deliveries from one day to the next.

Material requirements consider not only the immediate ingredients of a Product but
also the ingredients needed to produce its internally prepared components, as
described by their [Recipes](core-domain-model.md#321-recipe-and-recipe-item). Available
stock is considered before expanding these requirements. If an internally produced
component is already available in sufficient quantity, its ingredients do not need to
be calculated again. Otherwise, only the quantity that remains to be produced is
expanded through its Recipe.

Keeping the reference date, stock position, demand, and supplier conditions
together allows the restaurant to understand which inputs were used when
interpreting a result or comparing different planning situations. Later changes
to the forecast, the catalogue, the stock, or the supplier scenario do not alter
the meaning of a recorded calculation.

### 3.26 Planning Result, Material Requirement, and Replenishment Proposal

A PlanningExecution that could be calculated records a `PlanningResult`, and a
BomCalculation that could be calculated records a `BomResult`. Both contain `MaterialRequirement` values
for the Products needed to satisfy the demand. Each MaterialRequirement identifies
the Product and records the required quantity, the quantity available, the
quantity withdrawn, the hypothetical remaining stock, and any shortage, using the
Product's abstract stock units. In a PlanningResult it also identifies the date on
which the Product is needed. In a BomResult it also records the quantity of an
internally produced aggregate that has to be produced.

For example, if the restaurant requires more mozzarella than is available,
the calculation identifies the missing quantity rather than reporting a
negative stock balance. When an internally produced aggregate is needed,
the calculation first uses its available stock and then determines the
ingredients required for the remaining production.

Where purchased materials must be replenished, the PlanningResult may
contain `ReplenishmentProposal` values. Each proposal identifies the Product
to obtain, the date on which it is needed, the number of packages and the units
in each one, the date on which the order should be placed, and the expected
delivery date. A SupplierOffer is a Value Object inside the
SupplierScenario Aggregate and cannot be referenced from outside it. The
proposal therefore references only Aggregate Roots by identity: the
SupplierScenario whose conditions were used, the Supplier, and the Product.
Since a scenario contains at most one offer per Supplier and Product, these
identities are sufficient to trace the offer. The applied conditions (price per
package, total cost, and lead time) are copied into the proposal, so that later
changes to the scenario do not alter the meaning of the result.

Supplier lead times and the planning reference date constrain the proposed
order dates. If a Product cannot be delivered before it is needed, the
result must identify that limitation instead of treating the requirement
as satisfied. A missing offer or an unverified supply capacity must not be
interpreted as guaranteed availability. The plan status summarises the outcome:
`INCOMPLETE` when a requirement remains unmet, `NEEDS_CONFIRMATION` when the plan
depends on a supply capacity that was not stated, and `COMPLETE` otherwise.

A ReplenishmentProposal expresses a possible purchasing action; it is not
an operational purchase order. Producing a result does not place orders, consume
ingredients, or modify stored stock.

The stock consumed by operational orders is recorded separately. A
`ConsumptionConfirmation` is the explicit decision to withdraw the stock of an
operational BomCalculation. It records when and by whom it was made,
when known, and the `StockWithdrawal` of each Product.

---

## 4. Business Rules and Constraints

### 4.13 Consumption Forecast Validity

A ConsumptionForecast must have a valid period with a start date no later
than its end date. ForecastEntry dates must lie within that period, quantities
must be non-negative integers, and referenced Products must be known and
sellable. Where a PizzaSize is specified, it must be applicable to the
forecast Product.

A forecast cannot contain two entries for the same date, Product, and
applicable PizzaSize. Missing entries mean zero consumption. Changes to a
forecast must preserve the meaning and traceability of earlier results,
including the forecast version used for each calculation.

### 4.14 Supplier Scenario and Offer Validity

Supplier identifiers must be unique within a SupplierScenario.
SupplierOffers must refer to listed Suppliers and existing Products. Duplicate
supplier/product offers within a scenario are invalid, and a Product is listed
at most once. Each offer must have a non-negative EUR price, a positive integer
quoted stock-unit quantity, and a non-negative delivery lead time in calendar
days. An optional supply limit, when provided, is a positive
integer number of stock units. Only purchasable Products may receive offers:
predefined pizzas and internally produced Products ([rule 4.11](core-domain-model.md#411-production-mode-and-recipe-consistency)) cannot be
bought from a supplier. All problems in the supplier data are reported
together, each identifying the affected entry.

SupplierScenario data must be explicitly confirmed before it is used as a
confirmed planning input. Invalid data cannot silently replace the last
valid dataset. Missing supplier offers must be reported; they must not be
interpreted as a zero-cost offer or as guaranteed unlimited supply.

Manually prepared or LLM-generated offers must be identified as simulated.
Supplier selection compares prices on a common stock-unit basis and considers
whether the supplier can meet the required delivery date. Incompatible units
or missing information must be reported.

### 4.15 Planning and Stock Simulation Rules

Material planning uses a consistent set of Product, BOM, stock, forecast,
and supplier inputs. Every result must identify its calculation and the origin,
version, or retrieval time of relevant inputs. If any input is simulated, the
result must be marked as simulated.

Planning calculations may compute hypothetical stock balances and carry them,
along with planned deliveries, from one forecast day to the next. They must
not alter stored StockInformation, including the original stock snapshot.
Only separately confirmed operational consumption may update actual stock,
and it must not be deducted twice.

Consumption can be confirmed only for an operational BomCalculation that has a
result without shortages, and only once. Each operational order must be an
existing Order, identified by its order number, and an order whose consumption
was already confirmed in another calculation is refused. The stock of the affected Products must still be
the one captured by the calculation; otherwise it must be recalculated.
PlanningExecutions and simulated BomCalculations never change stock.

Daily requirements are due at the start of the corresponding day. Proposed
order dates cannot precede the planning reference date. Supplier lead times
are measured in calendar days. Late or unmet requirements must be identified,
not presented as fully satisfied. Missing supplier capacities must not be
interpreted as zero or as verified unlimited availability.

Available stock of an aggregate is used before the remaining requirement is
expanded into ingredients. A purchased aggregate is replenished directly and is not
expanded into ingredients for the same unmet demand. The same stock or material demand
must never be counted twice through both an aggregate and its ingredients.

### 4.16 Planning Result and Replenishment Validity

A recorded result cannot be changed.

MaterialRequirement values must represent valid non-negative quantities.
The calculated hypothetical remaining stock must not be negative, even when
requirements exceed available stock; the unmet quantity is reported as a
shortage instead.

ReplenishmentProposals must refer, by identity, to the Product being
replenished, the selected Supplier, and the SupplierScenario whose offer was
used, and must preserve a copy of the applied conditions (price and lead
time). Quantities are proposed in whole packages. Proposals never reference a
SupplierOffer directly, since it is internal to
the SupplierScenario Aggregate. Their order dates, expected
delivery dates, and quantities must remain consistent with the planning
reference date, supplier lead time, and any stated supply limits.

A ReplenishmentProposal is a recommendation only. Material planning does not create operational PurchaseOrders or commit operational stock changes.
Repeated execution must not produce duplicate operational orders.

---

## 5. Modelling Decisions

The decisions described in [Section 5 of the Core Domain Model](core-domain-model.md#5-modelling-decisions)
also apply to this context.

### 5.1 Entities and Value Objects

#### Entities

| Entity | DDD Rationale |
|---|---|
| `ConsumptionForecast` | Its identity and version distinguish a named forecast and its historical daily demand data. |
| `Supplier` | Its identity distinguishes a source of materials or products independently of individual offers. |
| `SupplierScenario` | Its identity and version distinguish a coherent set of supplier conditions confirmed for planning. |
| `PlanningExecution` | Its identity distinguishes a particular run of a forecast, together with the inputs captured and the result obtained. |
| `BomCalculation` | Its identity distinguishes a particular calculation for submitted orders and its possible consumption confirmation. |

#### Identity of each Entity

| Entity | Identity | Example |
|---|---|---|
| `Supplier` | Supplier code | `SUP-001` |
| `ConsumptionForecast`, `SupplierScenario`, `PlanningExecution`, `BomCalculation` | Identifier without business meaning | — |

#### Value Objects

| Value Object | DDD Rationale |
|---|---|
| `ForecastEntry` | Its meaning is determined by its date, Product, applicable size, and forecast quantity. |
| `ScenarioProduct` | Its meaning is determined by the Product listed in a SupplierScenario and the offers available for it. |
| `SupplierOffer` | Its meaning is determined by the offered Product, Supplier, and commercial conditions in a SupplierScenario. |
| `PlanningInputs`, `BomInputs` | Their meaning is determined by the versions and the stock captured for a calculation. |
| `StockSnapshot` | Its meaning is determined by the captured inventory state used as a planning input. |
| `StockSnapshotItem` | Its meaning is determined by the Product and available stock units within a StockSnapshot. |
| `SubmittedOrder`, `SubmittedOrderItem` | Their meaning is determined by the order reference, pizzas, sizes, and quantities evaluated by a BomCalculation. |
| `PlanningResult`, `BomResult` | Their meaning is determined by the outcome of the calculation that records them. |
| `MaterialRequirement` | Its meaning is determined by the Product, the date when applicable, and the calculated quantities. |
| `ReplenishmentProposal` | Its meaning is determined by the proposed Product, supplier conditions, quantity, and dates. |
| `ConsumptionConfirmation` | Its meaning is determined by the decision made, its date, and the withdrawals it records. |
| `StockWithdrawal` | Its meaning is determined by the Product and the quantity withdrawn. |

### 5.2 Aggregate Boundaries and Aggregate Roots

#### **Consumption Forecast Aggregate**

`ConsumptionForecast` is an Aggregate Root responsible for the integrity of
its forecast period, version, and collection of ForecastEntries. Products
and PizzaSizes referenced by entries retain independent lifecycles.

#### **Supplier Aggregate**

`Supplier` is an Aggregate Root with an independent identity. A Supplier can
participate in different supplier scenarios without being owned by them.

#### **Supplier Scenario Aggregate**

`SupplierScenario` is an Aggregate Root responsible for its own version,
confirmation state, and its ScenarioProduct and SupplierOffer values. Its offers refer to Supplier
and Product Aggregates but do not own them.

#### **Planning Execution Aggregate**

`PlanningExecution` is an Aggregate Root representing one recorded run of a
ConsumptionForecast. It owns the captured PlanningInputs, including its own
StockSnapshot, and the PlanningResult with its MaterialRequirement and
ReplenishmentProposal values. This boundary keeps a result together with the exact
inputs that produced it. ConsumptionForecasts, Products, Suppliers, and
SupplierScenarios remain outside its ownership and are referenced only by the
identity of their Aggregate Roots. SupplierOffers, being internal to the
SupplierScenario Aggregate, are never referenced directly; the
ReplenishmentProposal instead keeps a copy of the applied offer conditions
required for historical interpretation.

#### **BOM Calculation Aggregate**

`BomCalculation` is an Aggregate Root representing one recorded calculation for
submitted pizza orders. It owns the SubmittedOrders, the captured BomInputs, the
BomResult with its MaterialRequirement values, and the ConsumptionConfirmation.
This boundary ensures that consumption is confirmed at most once and only when the
result allows it. Products and PizzaSizes are referenced by identity.

`StockSnapshot`, `StockSnapshotItem`, and `MaterialRequirement` belong to both the
PlanningExecution and the BomCalculation Aggregates. Each Aggregate owns its own
values, which are created, kept, and accessed only through its root, so nothing is
shared between the two.

## 6. Assumptions

No additional assumptions were made for this context.
