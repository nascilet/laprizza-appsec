# Kitchen Configuration Domain Model

## 1. Purpose

This document describes how LaPrizza defines several arrangements for its kitchen and
selects the one currently in use. Each configuration establishes the dimensions of
the kitchen, its equipment, its assembly line, and the kitchen resources used to
prepare pizzas. It also describes the availability of those resources and the
timing rules from which preparation durations are calculated.

This document complements the [Core Domain Model](core-domain-model.md) and continues the
numbering of its Sections 3 and 4. Its rules are numbered 4.12 and 4.17–4.20,
because 4.13–4.16 belong to [Planning Management](planning-management.md).

### Main Representation

![Kitchen Configuration domain model](diagrams/svg/kitchen-configuration.svg)

[PlantUML source](diagrams/puml/kitchen-configuration.puml)

---

## 2. Domain Concepts

The concepts and terminology are documented in the
[Domain Glossary](glossary.md). This part of the domain includes concepts related to:

- kitchen configurations and the active configuration;
- kitchen dimensions, walls, and wall openings;
- kitchen equipment, its dimensions, and its placement;
- the automated pizza assembly line;
- the kitchen resources used to prepare pizzas (assembly employees and ovens), their availability, and the revisions of each configuration;
- the versioned timing rules from which assembly and cooking durations are calculated.

### Aggregates

| Aggregate root | Responsibility |
|---|---|
| Kitchen Configuration | Identified by its code. Owns its dimensions, equipment, assembly line, walls and kitchen resources, its current revision, and whether it is the active configuration. |
| Resource Availability | A period during which a kitchen resource, or some slots of an oven, cannot be used. Recorded with a reason and never rewritten; it may be revoked. |
| Preparation Timing Rules | A version of the assembly and cooking timing parameters, the timing role of each pizza component type, and the precedence between preparation activities. |

### References to other contexts

- [Food Preparation](core-domain-model.md#319-preparation-activity-and-kitchen-resource) assigns its preparation activities to the kitchen resources of the active configuration and uses the timing rules to obtain their durations.
- [Orders](core-domain-model.md#315-order-and-order-item) obtain the dough units of each ordered pizza through the dough role of the active timing rules.
- Planned work refers to the configuration revision and timing-rules version it was planned with.

The relationships between all the contexts are shown in the
[Context Map](context-map.md).

---

## 3. Domain Relationships

### 3.22 Kitchen Configuration and Spatial Layout

LaPrizza may maintain different arrangements of its kitchen equipment and
assembly-line elements. Each arrangement describes the physical space
available and where the relevant elements are positioned within that space.
A `KitchenConfiguration` represents one such arrangement and has an
identifier, a descriptive name, and an active or inactive state.

Each KitchenConfiguration has `KitchenDimensions` describing the width, depth,
and height of the kitchen, in metres. It contains `KitchenEquipment`, identified
within the configuration, each with a name, a type (such as a counter, a
refrigerator, or a wood-fired oven), and a category that distinguishes general
kitchen equipment from assembly-line equipment. Each item has its own
`EquipmentDimensions` and a `KitchenElementPlacement` recording its position,
rotation, and scale in three dimensions. Positions are measured from the centre
of the kitchen floor to the centre of the base of the equipment: X describes
width, Y depth, and Z height. Rotations are measured in radians.

The configuration also defines one `AssemblyLine`, with a flow direction (left to
right or right to left), a main counter, and the equipment that takes part in or supports the flow. It may
describe the kitchen `Walls`, with their finish and their `WallOpenings` (doors
and windows).

The layout must identify the appropriate visual representation of each element,
so that the kitchen can be displayed consistently.

A configuration also defines its `KitchenResources`: the assembly employees and
ovens to which preparation activities are assigned, each with its capacity. A
KitchenResource may be bound to the equipment item or assembly-line placement
that represents it in the 3D view; the binding presents the resource but does
not define it. Equipment that is not bound to a resource is not used for
scheduling.

Every change to the content of a configuration, including its resources,
produces a new revision, so that planned work can always be related to the
layout and resources it was planned with. The `ResourceAvailability` of a
resource and the `PreparationTimingRules` change independently of the layout
and are described by their own Aggregates.

The restaurant may preserve several KitchenConfigurations while using one
active configuration. Activating a different valid
configuration replaces the previous active arrangement. The active
configuration must not be removed without first selecting a valid
replacement. Invalid dimensions, placements, identifiers, or visual representations
must not be accepted as an active kitchen layout.

---

## 4. Business Rules and Constraints

### 4.12 Kitchen Configuration Validity

A KitchenConfiguration must have a unique identifier, descriptive name,
valid positive kitchen dimensions, and valid element placements. Each element
identifier must be unique within the configuration; positions, orientations,
scales, and visual representations must satisfy the layout validation rules.

Once a KitchenConfiguration has been activated, exactly one valid
KitchenConfiguration must be active. Activating another configuration deactivates the previous one
as a single consistent operation. The active configuration cannot be deleted until a valid
replacement is activated. Invalid content must not replace
the last valid configuration.

A configuration contains at least one KitchenEquipment. Dimensions and scales must
be positive on every axis. The AssemblyLine must reference exactly one main
counter, which is equipment of type counter. Its flow and supporting equipment are
optional, must exist in the configuration, and may each appear in only one role.

### 4.17 Kitchen Resources

A KitchenConfiguration may define KitchenResources: assembly employees
and ovens. Each resource has an identifier unique within the configuration, a
type and a capacity. An assembly employee prepares one pizza at a time; an oven
has one or more pizza slots. The number of resources is a parameter of each
configuration, not a fixed limit. Planning requires at least one assembly
employee and one oven in the active configuration.

A resource may be bound to the 3D object that represents it: an equipment item
or an assembly-line placement. The binding must point to an existing object.
The scene is a projection of the resources and never their authority.

### 4.18 Configuration Revisions

Every change to the content of a KitchenConfiguration, including its
resources, creates a new revision with an increasing number. Revisions are
immutable and remain available after the configuration is deleted, so that a
saved plan can always be interpreted with the layout and resources it used.

### 4.19 Resource Availability

A resource of the active configuration may be made unavailable for a period,
completely or, for an oven, in some of its slots. The period starts before it
ends, or has no end until further notice. A reason is mandatory. Availability
changes are operational state: they do not create a configuration revision.
A change is never edited; a mistaken change is revoked with a reason, and both
remain in history.

### 4.20 Preparation Timing Rules

Timing rules are versioned. A version is created as a draft, never changes,
and applies only after it is activated; at most one version is active and the
previous one is retired but kept. Exactly one pizza component type has the
dough role, from which the dough units of a pizza are obtained. Activating a
version requires a timing role for every pizza component type and the
resources each preparation activity needs. Assembly precedes cooking, and
dependencies between activities must not be unknown, self-referencing or
cyclic. The back end stores the parameters; the planning service calculates
the durations.

---

## 5. Modelling Decisions

The decisions described in [Section 5 of the Core Domain Model](core-domain-model.md#5-modelling-decisions)
also apply to this context.

### 5.1 Entities and Value Objects

#### Entities

| Entity | DDD Rationale |
|---|---|
| `KitchenConfiguration` | Its identity distinguishes a managed kitchen layout, including which configuration is currently active. |
| `KitchenEquipment` | Its identifier distinguishes an item within a KitchenConfiguration and allows the AssemblyLine to reference it. |
| `AssemblyLine` | Its identifier distinguishes the line defined within a KitchenConfiguration. |
| `KitchenResource` | Its identifier distinguishes an assembly employee or oven within a KitchenConfiguration and is referenced by plans, executions and availability records. |
| `ResourceAvailability` | Its identity distinguishes each recorded period of unavailability, which has its own lifecycle (recorded, revoked). |
| `PreparationTimingRules` | Its version distinguishes each set of timing parameters, which has its own lifecycle (draft, active, retired). |

#### Identity of each Entity

| Entity | Identity | Example |
|---|---|---|
| `KitchenConfiguration` | Business code | `laprizza-back-wall-kitchen` |
| `KitchenConfiguration` revision | Code and revision number | `laprizza-back-wall-kitchen@3` |
| `ResourceAvailability` | Opaque identifier | UUID |
| `PreparationTimingRules` | Version | `TR-001` |

`KitchenEquipment`, `AssemblyLine` and `KitchenResource` are identified only within their KitchenConfiguration (e.g. `oven-1`).

#### Value Objects

| Value Object | DDD Rationale |
|---|---|
| `KitchenDimensions` | Its meaning is determined by the spatial dimensions of a KitchenConfiguration. |
| `EquipmentDimensions` | Its meaning is determined by the size of the equipment it describes. |
| `KitchenElementPlacement` | Its meaning is determined by the position, rotation, and scale of the equipment it describes. |
| `Wall` | Its meaning is determined by its side, finish, and openings within a KitchenConfiguration. |
| `WallOpening` | Its meaning is determined by its type, position, and dimensions within a Wall. |
| `SceneBinding` | Its meaning is determined by the equipment item or placement that represents a KitchenResource. |
| `PreparationActivityDefinition` | Its meaning is determined by the activity (assembly or cooking), the resource type it uses and the activities it depends on, within PreparationTimingRules. |

### 5.2 Aggregate Boundaries and Aggregate Roots

#### **Kitchen Configuration Aggregate**

`KitchenConfiguration` is an Aggregate Root because a layout has its own
identity, lifecycle, and activation state. It owns its `KitchenEquipment` and
`AssemblyLine` Entities and the Value Objects describing dimensions, placement,
and walls. Equipment is referenced only within its
configuration. Its `KitchenResource` Entities belong to the configuration, so their
number and capacities are versioned with the layout and mapped to its 3D
objects. This replaces the earlier model in which KitchenResource was an
independent Aggregate of Food Preparation ([ADR-0027](../architecture/adr/0027-versioned-planning-reference-data.md)).

#### **Resource Availability Aggregate**

Availability changes are separate Aggregates because they change far more
often than the layout and must not create configuration revisions. Each one
references its configuration and resource by identifier.

#### **Preparation Timing Rules Aggregate**

Timing rules are a separate Aggregate because they are business parameters
shared by any kitchen layout and have their own versioned lifecycle. They
reference pizza component types by code.

## 6. Assumptions

No additional assumptions were made for this context.
