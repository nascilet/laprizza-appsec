# ADR-0027: Versioned Planning Reference Data

**Status:** Accepted

**Decision Scope:** Domain Model, Versioning, and Planning Integration

## 1. Context and Problem

Sprint 3 introduces pizza scheduling, which depends on reference data that must remain interpretable after it changes:

- BCK13 requires extending the existing kitchen configuration with "operational resource identifiers, type, availability and capacity", mapping them "to the existing kitchen JSON and 3D objects without making the 3D scene an independent authority", maintaining "versioned dough quantities and component entries by pizza size, the assembly rules in AI07, and the cooking rule", and retaining "versions needed by saved plans and history".
- BCK13 also requires authorized availability changes "with a reason and effective time or blocking interval", exposed to AI for replanning, and the validation of "missing resources and impossible dependencies".
- BCK14 requires every plan to be bound to its kitchen/resource configuration version, and execution or playback to be blocked when the configuration has changed, "rather than remap resources silently".
- WEB10 requires the viewer to load the selected plan's matching configuration version.
- AI07 states that the back end stores and versions the timing inputs, while Prolog calculates the durations.

The current kitchen configuration is a spatial JSON document updated in place: it has no history, no assembly employees or ovens as resources, and a single oven placement in the 3D layout. Pizza component types have business codes but no timing meaning, so the dough of a pizza cannot be identified from them. There are no timing rules.

## 2. Decision Drivers

- Keep saved plans and history interpretable after the kitchen, its resources, or the timing rules change.
- Extend the existing kitchen configuration instead of creating a parallel model.
- Keep the 3D scene as a projection of the resources, never their authority.
- Avoid invalidating plans when only resource availability changes.
- Keep duration calculation in the planning service and parameters in the back end.
- Remain compatible with existing kitchen documents and the current viewer.

## 3. Considered Alternatives

### Alternative A — Configuration Revisions, Append-Only Availability, and Versioned Timing Rules

Add kitchen resources to the kitchen configuration and keep an immutable revision for every change. Record availability changes separately and append-only. Store timing rules as separate versions with a single active version.

**Advantages:**
- Each kind of data has the lifecycle that fits how often it changes.
- Plans can reference an exact configuration revision and timing-rules version.
- Availability changes do not invalidate the layout or its revisions.

**Disadvantages:**
- Introduces three new collections.
- Requires more validation across them.

### Alternative B — Everything Inside the Kitchen Configuration

Store resources, availability, and timing rules in the kitchen configuration document, with a revision for every change.

**Advantages:**
- A single concept to manage.

**Disadvantages:**
- A ten-minute oven outage would create a new layout revision and invalidate plans without reason.
- Timing rules would be duplicated in every kitchen layout.

### Alternative C — Independent Kitchen Resource Aggregate

Model kitchen resources as a separate aggregate, unrelated to the kitchen configuration.

**Advantages:**
- Follows the original Sprint 1 domain model.

**Disadvantages:**
- Contradicts the requirement to extend the existing kitchen configuration.
- Duplicates the mapping between resources and 3D objects.

### Alternative D — Current Values Only

Keep only the current configuration and rules, without versions.

**Advantages:**
- Simplest option.

**Disadvantages:**
- Saved plans could not be interpreted after a change, violating BCK14 and WEB10.

## 4. Decision

The team adopts **configuration revisions, append-only availability, and versioned timing rules**.

### Kitchen Resources

The kitchen configuration document gains a list of kitchen resources, the operational resources of BCK13. Each resource has an identifier unique within the configuration (e.g. `oven-1`), a type (`ASSEMBLY_EMPLOYEE` or `OVEN`), an optional name, a capacity, and an optional scene binding.

An assembly employee has capacity one; an oven has one or more pizza slots. The number of resources is a parameter of each configuration. Planning requires at least one assembly employee and one oven in the active configuration.

A scene binding links a resource to an equipment item or to an assembly-line placement and must point to an existing object. The oven placement accepts a single object or a list, so that existing documents remain valid and several ovens can be represented. Resources without a binding remain valid; the viewer shows them through markers, labels, or a linked timeline.

### Configuration Revisions

Every change to the content of a kitchen configuration, including its resources, creates a new revision with an increasing number. Each revision is stored as an immutable copy identified by the configuration code and revision number, and is kept when the configuration is deleted.

Updates may carry the revision that was read; an update based on an outdated revision is rejected. Plans reference the configuration code and revision, and playback loads that revision.

### Resource Availability

Availability changes are a separate, append-only aggregate. A change identifies the resource, a start, an optional end (open-ended until further notice), an optional number of unavailable oven slots, a mandatory reason, and its author. Changes refer to the resources of the active configuration.

A change is never edited. A mistaken change is revoked with a reason and remains in history. Availability changes do not create configuration revisions.

### Timing Rules

Timing rules are a separate, versioned aggregate (e.g. `TR-001`) with the lifecycle draft, active, and retired. A version contains:

- the assembly parameters (dough preparation, sauce application, toppings and cheeses) and cooking parameters defined in AI07, in seconds;
- the timing role (dough, sauce, cheese, or topping) of each pizza component type, with exactly one dough role;
- the preparation activities, assembly then cooking, with the resource type each one uses.

A version never changes after creation. Activation requires a role for every pizza component type and the resources each activity needs in the active kitchen, and retires the previous active version in the same transaction. Unknown, self-referencing, or cyclic activity dependencies are rejected.

The initial version contains the values of the Sprint 3 specification and is active from the start. Order submission identifies the dough of each pizza through the dough role of the active version.

### Exposure to the Planning Service

The planning service reads, in a single request, the active configuration revision with its resources, the availability changes for the requested period, and the active timing rules. The back end never calculates durations.

## 5. Rationale

Separating the three kinds of data matches how often each changes: layouts and resources change rarely and define what a plan refers to, availability changes frequently and only constrains scheduling, and timing rules are business parameters shared by any layout.

Immutable revisions make the BCK14 and WEB10 requirements decidable by comparing version numbers, instead of guessing whether a plan still matches the current kitchen.

Storing resources inside the kitchen document extends the existing configuration as required, keeps their mapping to the 3D objects in one place, and allows them to be imported, exported, and edited with the existing management page.

Timing roles give component types the meaning the timing rules need without changing the existing pizza component types.

Keeping the oven placement compatible with a single object avoids breaking existing documents and the current viewer.

## 6. Consequences

### Positive

- Saved plans and history remain interpretable after any change.
- Resource availability can change without invalidating plans or layouts.
- Timing rules can evolve through new versions while earlier plans keep their meaning.
- The planning service receives consistent inputs in a single request.

### Negative and Risks

- Three new collections must be maintained and validated together.
- The viewer must learn to represent several ovens and bind them to the resources (VIS08).
- If a pizza component type is created without a timing role, timing rules cannot be activated until a new version assigns one.
- Changing timing rules affects the durations of pizzas not yet planned; plans made with an earlier version keep its reference.

## 7. Architectural Impact

The kitchen configuration aggregate gains kitchen resources and a revision number, and a new collection keeps its immutable revisions.

Two new aggregates are introduced: resource availability and preparation timing rules. Kitchen resources are no longer an independent aggregate of Food Preparation, as in the original domain model.

The API gains endpoints to read configuration revisions, consult resources and their availability, record and revoke availability changes, and create, list, and activate timing-rules versions, together with a planning-service dataset combining these inputs.

Plans (BCK14), execution (BCK16), and the viewer (WEB10, VIS08) must reference the configuration code and revision and the timing-rules version they use.

## 8. Validation

The implementation must demonstrate that:

- A configuration with two assembly employees and two multi-slot ovens is accepted, and invalid resources or scene bindings are rejected.
- Existing kitchen documents without resources remain valid.
- Every configuration change creates a new revision, earlier revisions remain readable, and updates based on outdated revisions are rejected.
- Availability changes require a reason and a valid interval, refer to existing resources, and can be revoked without being deleted.
- The specification timing rules are active from the start.
- A new timing-rules version is a draft until activated, and activation retires the previous version.
- Activation is rejected when a component type has no role or the active kitchen lacks a required resource type.
- Impossible activity dependencies are rejected.
- The planning service receives the active revision, resources, availability, and timing rules in one response.
