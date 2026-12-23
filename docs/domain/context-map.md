# Context Map

The map shows the principal business concepts of LaPrizza and the relationships between them. Each concept belongs to one context, identified in the first table. The second table describes the information exchanged between contexts. [Core Domain Model](core-domain-model.md) · [Domain Glossary](glossary.md)

![LaPrizza Context Map](diagrams/svg/context-map.svg)

[PlantUML source](diagrams/puml/context-map.puml)

## Domain boundaries

| Context | Concepts in the map |
|---|---|
| [Customer Profile](core-domain-model.md#31-customer-address-and-marketing-consent) | Customer, Dietary Restriction |
| [Product Catalogue and Stock](core-domain-model.md#33-product-and-product-category) | Product, Product Category, Allergen, Pizza Size, Pizza Component Type, Component Size Configuration, Stock Information, Predefined Pizza, Recipe |
| [Orders](core-domain-model.md#314-customer-and-order) | Order, Order Item, Pizza Configuration, Delivery Marker Assignment, Pizza Work Item |
| [Food Preparation](core-domain-model.md#317-pizza-work-item-and-preparation-activity) | Preparation Activity, Food Preparation Schedule |
| [Kitchen Configuration](kitchen-configuration.md) | Kitchen Configuration, Kitchen Resource, Resource Availability, Preparation Timing Rules |
| [Planning Management](planning-management.md) | Consumption Forecast, Supplier, Supplier Scenario, Supplier Offer, Planning Execution, BOM Calculation, Consumption Confirmation, Stock Snapshot, Planning Result, Material Requirement, Replenishment Proposal |

## Context relationships

| Source → recipient | Information exchanged |
|---|---|
| Product Catalogue and Stock → Customer Profile | Allergens to which dietary restrictions may relate. |
| Product Catalogue and Stock → Orders | Products, pizza sizes, configuration rules and prices used to record what was ordered. |
| Product Catalogue and Stock → Planning Management | Products, pizza sizes, recipes, production modes and the stock captured for a calculation. |
| Planning Management → Product Catalogue and Stock | Stock withdrawals of a confirmed operational BOM calculation. |
| Orders → Planning Management | Order numbers and the order-time snapshots of their pizzas, evaluated by an operational BOM calculation. |
| Kitchen Configuration → Orders | The dough role of the active timing rules, which identifies the dough units of each ordered pizza. |
| Customer Profile → Orders | Customer number when the customer is identified. |
| Orders → Food Preparation | The pizza work items of confirmed orders, with their groups, delivery markers, confirmation times and snapshots. |
| Food Preparation → Orders | Pizza progress (started, completed) that makes an order ready and releases its delivery marker. |
| Kitchen Configuration → Food Preparation | The kitchen resources of the active revision, their availability, and the timing rules from which durations are calculated. |
| Product Catalogue and Stock → Kitchen Configuration | Pizza component types, to which the timing rules assign roles. |
