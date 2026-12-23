# System Context View

## 1. Purpose

The System Context View identifies the boundaries of the LaPrizza Information System, its main actors, and their interactions with the system.

It provides a high-level understanding of the environment in which LaPrizza operates, focusing on **who interacts with the system and for what purpose**.

At this level, LaPrizza is represented as a single software system. Its internal structure, components, technologies, and communication mechanisms are addressed in other architectural views.

## 2. System Overview

LaPrizza is an information system designed to support the management and daily operations of a pizza restaurant.

This view shows the target system capabilities. The Sprint 2 implementation covers customer and product management, catalogue and stock, management and visualization of kitchen layouts, and material planning. Ordering, food preparation scheduling, and interactive pizza customization are planned capabilities.

These capabilities are available to different actors according to their responsibilities and access permissions.

## 3. Primary Presentation

The following C4 System Context Diagram illustrates the LaPrizza Information System, its main actors, and their interactions.

![LaPrizza System Context Diagram](../diagrams/svg/system-context.svg)

**PlantUML source:** [system-context.puml](../diagrams/puml/system-context.puml)

The diagram represents LaPrizza as a single software system and deliberately omits its internal architectural decomposition.

## 4. Element Catalog

This section describes the elements and relationships represented in the System Context Diagram.

### 4.1 Elements

| Element | Type | Responsibility |
|---|---|---|
| **LaPrizza Information System** | Software System | Provides integrated restaurant management, ordering, pizza customization, and operational planning capabilities. |
| **Customer** | Person | Uses customer-facing services, including catalogue consultation, pizza customization, and ordering. |
| **Restaurant Staff** | Person | Performs daily restaurant operations, including order handling, stock management, and food preparation. |
| **LaPrizza Manager** | Person | Manages restaurant resources, business information, and operational planning. |
| **System Administrator** | Person | Administers the information system, including user accounts and access management. |

The actors represent roles interacting with LaPrizza rather than internal software components or necessarily distinct domain entities.

### 4.2 Relationships

| Source | Destination | Interaction | Description |
|---|---|---|---|
| Customer | LaPrizza Information System | Uses customer services | Accesses customer-facing functionality provided by the system. |
| Restaurant Staff | LaPrizza Information System | Performs operations | Uses the system to support daily restaurant activities. |
| LaPrizza Manager | LaPrizza Information System | Manages restaurant | Uses the system to manage business information, resources, and operations. |
| System Administrator | LaPrizza Information System | Administers system | Uses administrative functionality to manage system access and administration. |

These relationships describe high-level interactions. They do not specify individual use cases, technical interfaces, or authorization rules.

## 5. Architectural Boundaries and Constraints

The LaPrizza Information System is represented as a single software system encompassing its restaurant management, ordering, pizza customization, and operational planning capabilities.

The following boundaries apply to this view:

- **System boundary:** all capabilities developed as part of the LaPrizza solution are considered within the system boundary.
- **Actor interactions:** the diagram identifies the main user roles and their relationships with LaPrizza.
- **Internal architecture:** frontend applications, backend services, databases, and planning components are intentionally omitted at this level.
- **External systems:** no external third-party systems are represented in the current diagram.
- **Functional scope:** detailed capabilities and actor interactions are documented in the Functional View.
- **Technical decomposition:** internal applications, services, and their communication mechanisms are documented in the Container View.

The System Context View does not prescribe implementation technologies, deployment decisions, or internal component responsibilities.

## 6. Related Documentation

- [Functional View](02-functional-view.md) — details the main system capabilities and their interactions with the actors.
- [Container View](03-container.md) — describes the internal decomposition of LaPrizza into applications, services, and data stores.
