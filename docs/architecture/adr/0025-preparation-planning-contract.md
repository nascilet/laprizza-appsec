# ADR-0025: Preparation Planning Contract v1 and Immutable Planning Inputs

**Status:** Proposed (to be reviewed with the owners of BCK14 and WEB11)

**Decision Scope:** AI Planning Integration, API Contracts, and Simulation Isolation

**Extends:** [ADR-0013](0013-ai-planning-service.md) · **Related:** [ADR-0026](0026-operational-write-consistency.md), [ADR-0027](0027-versioned-planning-reference-data.md), [ADR-0028](0028-order-access-for-guests-and-customers.md), [ADR-0030](0030-stock-consumption-transition.md)

## 1. Context and Problem

Sprint 3 schedules pizza assembly and cooking in Prolog, and the same schedule is reviewed in the SPA, saved and activated by the back end, and played back by the kitchen viewer:

- AI07 requires the planning service to return "the input, kitchen/resource and timing-rule versions, shared plan origin, dispatch sequence, resource assignments, activity start/end offsets and durations, both objective totals and any feasibility errors through the API consumed by WEB11".
- WEB11 requires "the versioned JSON planning contract defined jointly with the back-end and AI services", timings expressed as "start/end offsets in seconds from one explicit plan origin, shared by every activity and resource", "one versioned JSON example covering a complete planning request and result", and a simulation path that keeps "simulation status throughout requests, results and playback".
- BCK14 saves each plan with its "input snapshot, kitchen/resource configuration version, algorithm and parameters", and rejects stale proposals.
- AI10 and AI12 compare algorithms on "the same resources, input snapshot and decoder", and AI12 exposes both heuristics "by name through the AI API and SPA".
- ARC06 asks for versioned contracts and for the "ownership of operational data versus simulations".

ADR-0013 makes the planning service pull its data from the back end. The data needed for scheduling is served by two independent endpoints: the preparation queue (BCK12) and the preparation definitions (BCK13). Two reads at different moments may combine a queue and a kitchen that never coexisted, and a later read of the same endpoints cannot reproduce an earlier result.

## 2. Decision Drivers

- A single contract shared by the back end, the planning service, the SPA and the viewer.
- Reproducible inputs, so that every algorithm and every report uses the same data.
- The back end as the authority over operational data (ADR-0013).
- Failing closed: an invalid or incomplete result never reaches playback.
- Simulations never produce operational effects.
- No personal data in planning inputs.

## 3. Considered Alternatives

### Alternative A — Immutable Snapshot Created by the Back End and Pulled by the Planning Service

The back end captures the queue, the kitchen revision, availability and timing rules in one immutable document and sends its identifier to the planning service, which reads it once.

**Advantages:**
- All inputs belong to the same instant and can be read again later.
- Plans, reports and comparisons refer to the same snapshot identifier.
- Keeps the pull model of ADR-0013 and a stateless planning service.

**Disadvantages:**
- Introduces a new collection and an additional endpoint.

### Alternative B — Back End Pushes the Complete Input in the Request Body

**Advantages:**
- A single request.

**Disadvantages:**
- Contradicts ADR-0013, where push was rejected.
- The input is not stored for BCK14 or the reports unless it is duplicated.

### Alternative C — Planning Service Reads the Live Endpoints

**Advantages:**
- Reuses the existing endpoints without changes.

**Disadvantages:**
- No common instant, no reproducibility, and no way to prove that different algorithms used the same input.

### Alternative D — Informal Contract Described in Each User Story

**Advantages:**
- No initial cost.

**Disadvantages:**
- Each consumer would implement a different interpretation, and ENG04 and ARC06 could not be demonstrated.

## 4. Decision

The team adopts **Alternative A — an immutable snapshot created by the back end and pulled by the planning service**, described by a versioned JSON contract.

### Planning Input Snapshot

A planning input snapshot is an immutable document identified by `PIS-<uuid>`. It contains:

- the complete order groups selected for the horizon, with every pizza of each group, including completed and in-progress pizzas and their recorded execution;
- the active kitchen configuration code and revision, and its resources;
- the availability changes that overlap the period, as blocking intervals;
- the complete active timing-rules version;
- the plan origin, the horizon and the simulation flag of each group.

It contains no customer names, contacts, dietary profiles, account identifiers or guest tokens; the type of client is recorded only as `ACCOUNT` or `GUEST`.

Snapshots are retained while any plan or report may refer to them. In Sprint 3 they are never deleted.

### Planning Flow

1. A Manager requests a schedule through `POST /api/planning/schedules`, choosing the horizon, the algorithm, its parameters and the computation budget.
2. The back end captures the snapshot and sends `POST /schedule` with the snapshot identifier, the algorithm and the budget to the planning service.
3. The planning service reads `GET /api/planning/schedule-inputs/{snapshotId}` with its service token.
4. The planning service validates the input, calculates the durations and the schedule, and returns the result.
5. The back end validates the result against the schema and returns it to the SPA as a **Proposed** schedule. Saving and activating it belongs to BCK14. *Update (BCK14):* the result is now also stored as a Proposed plan ([ADR-0034](0034-preparation-plan-lifecycle.md)). *Update (WEB11):* the SPA consumes v1 unchanged, reads the snapshot of a plan with the Manager session (`GET /api/preparation-plans/{planId}/inputs`) and checks results before playback ([ADR-0036](0036-spa-plan-timeline-and-playback-clock.md)).

### Contract `laprizza.preparation-planning/v1`

The schema and the single shared example are kept in [docs/contracts](../../contracts/):

- [preparation-planning-v1.schema.json](../../contracts/preparation-planning-v1.schema.json) defines the snapshot, the request and the result;
- [preparation-planning-v1.example.json](../../contracts/preparation-planning-v1.example.json) contains a complete synthetic request and result, used by the back end, the planning service and the viewer documentation.

The contract follows these rules:

- Every time is an integer number of seconds.
- The plan origin is the capture instant, an ISO-8601 timestamp with an explicit offset. Every activity and resource uses offsets from that single origin. Negative offsets appear only for confirmation, release and recorded execution.
- Activities are identified by `<workItemId>:<ASSEMBLY|COOKING>` and oven slots are numbered from one to the oven capacity.
- When an availability change blocks only some slots of an oven, the highest-numbered slots are the unavailable ones.
- The objective priority is fixed as total table waiting time, then total readiness gap.
- The algorithm is identified by name. AI07 provides `BASELINE` and `EXHAUSTIVE`; the AI12 heuristics add their names.
- Each result states its search space and an optimality claim: `NOT_CLAIMED`, `BEST_IN_SEARCH_SPACE` for a complete search under the shared decoder, or `GLOBAL` only when proven for the full model.
- Infeasible work is reported with `feasible: false`, diagnostics and the blocked work items, never with invented resources or durations.

### Versioning

Adding an optional property is a minor change, and readers ignore unknown properties. Removing a property or changing its meaning creates `v2`, and the back end accepts both versions during the transition.

### Simulation

Synthetic groups (`SIM-…`) have no order, delivery marker, execution record or stock effect. A result containing at least one synthetic group is marked `simulation: true`. A simulated plan can be played back but never activated.

### Revision of a Previous Plan (AI08)

Replanning after new work, a special pizza or a resource disruption uses the same request with an optional `baseline`: the previous result. The back end accepts a baseline only if it satisfies the contract and comes from a snapshot it captured; the planning service schedules the new snapshot with the same algorithms and adds an optional `revision` section to the result. The revision converts the baseline's offsets to the new plan origin and reports the groups added, removed or not comparable, the old and new totals over the same groups with a lexicographic verdict, the affected pizzas with their old and new allocation, and the baseline activities that can no longer happen. Both properties are optional, so this is a minor change of `v1`. When BCK14 stores plan versions, the back end can load the baseline from a saved plan instead of receiving it from the SPA.

Simulated special pizzas (VIS09/VIS10) are requested with the same endpoint. The back end validates them with the ordering rules and adds them as one synthetic group confirmed at the capture instant.

### Computation Budget

The computation budget is mandatory for exhaustive search. When the budget is exceeded, the service reports `SEARCH_BUDGET_EXCEEDED`; it never presents a partial search as complete. The back-end timeout must exceed the budget.

### Errors

The planning service keeps the existing error format `{code, message, problems[]}`, already mapped by the back-end planning adapter. Missing or invalid inputs return explicit codes such as `INPUT_SNAPSHOT_NOT_FOUND`, `DOUGH_UNITS_MISSING`, `COMPONENT_TYPE_ROLE_MISSING`, `KITCHEN_RESOURCE_MISSING` and `INVALID_TIMING_RULES`.

## 5. Rationale

Capturing the inputs once gives every consumer the same facts. The result of the baseline, the exhaustive search and the heuristics can be compared only if they used the same snapshot, and the report can cite that snapshot as the reproduction input.

The back end remains the only component that reads MongoDB. The planning service still pulls its data, as decided in ADR-0013, but reads a single consistent document instead of combining live endpoints.

Integer seconds from one origin avoid time-zone and rounding differences between Prolog, Node.js and the browser, and make overlapping intervals represent parallel work directly.

An explicit optimality claim prevents a restricted search from being reported as a global optimum, as AI10 and AI12 require.

## 6. Consequences

### Positive

- Results are reproducible from their snapshot identifier.
- One schema and one example are tested by every consumer, which provides the ARC06 evidence.
- Stale proposals can be detected by comparing versions (ADR-0027).
- Simulated work cannot reach operational records.

### Negative and Risks

- A new collection grows with every planning request; its retention must be reviewed if the volume becomes significant.
- The first version of the schema must be agreed before dependent features are implemented; until the BCK14 and WEB11 owners review it, changes may still be needed.

## 7. Architectural Impact

- The back end gains the planning input snapshot collection, `POST /api/planning/schedules` for Managers and `GET /api/planning/schedule-inputs/{snapshotId}` for the planning service.
- The planning service gains `POST /schedule` and its scheduling modules, described in the [AI Planning Service View](../views/ai-planning-service-view.md).
- BCK14 stores the snapshot identifier, versions and algorithm with each saved plan; WEB09, WEB11 and the viewer consume the result format.

## 8. Validation

The implementation must demonstrate that:

- The shared example validates against the schema in the back end, the planning service and the SPA.
- The back end rejects a planning-service result that does not satisfy the schema.
- The same snapshot and algorithm produce the same result.
- Planning inputs contain no personal data.
- An exhaustive request without a budget is rejected, and an exceeded budget is reported.
- A simulated result cannot be activated.
- Requesting a schedule does not change orders, executions or stock.
