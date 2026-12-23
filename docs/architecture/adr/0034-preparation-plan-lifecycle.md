# ADR-0034: Preparation Plan Lifecycle and Single Active Allocation

**Status:** Proposed
**Decision Scope:** Domain Model, Persistence, Concurrency and Planning Integration

## 1. Context and Problem

AI07 returns a proposed schedule from the planning service but does not store it ([ADR-0025](0025-preparation-planning-contract.md)). BCK14 turns these schedules into operational plans:

- "AI results begin as Proposed; saving records an immutable plan version with author, creation time, input snapshot, kitchen/resource configuration version, algorithm and parameters."
- "A Saved plan does not allocate operational work until an authorized Manager explicitly activates it. Reject invalid, infeasible or stale proposals."
- "At most one Active allocation may cover each pizza. Activation of a replacement must atomically supersede the replaced plan and preserve fixed completed/in-progress work and still-required allocations, with an audit record."
- "Bind every plan to its kitchen/resource configuration version. [...] If matching data is unavailable or the operational configuration has changed, block execution/playback [...] and require replanning rather than remap resources silently."

Two questions must be answered: where a Proposed schedule lives until the Manager saves it, and how the back end guarantees a single Active allocation per pizza when two Managers act at the same time.

## 2. Decision Drivers

- A saved plan must be exactly the schedule calculated by the planning service, not a copy edited by a client.
- Every plan must be traceable to its input snapshot, kitchen revision, timing-rules version and algorithm.
- The single Active allocation per pizza must hold under concurrent activations.
- Replacing a plan must never lose work that is still required.
- Planning, saving and activating must never change orders, executions or stock.

## 3. Considered Alternatives

### Alternative A — Proposed results stored by the back end, lifecycle in one aggregate, allocations protected by a unique index

The back end stores every schedule it receives as a `PreparationPlan` in state `PROPOSED`. Saving moves it to `SAVED` by identifier. Activation writes one allocation per planned pizza in a separate collection with a unique index on the pizza work item, inside the transaction that supersedes the replaced plans.

**Advantages:**
- The saved plan is the result the back end validated; the SPA only sends an identifier.
- The database enforces the single Active allocation, also under concurrency (same approach as the marker index of [ADR-0026](0026-operational-write-consistency.md)).
- One aggregate holds the whole lifecycle and its history.

**Disadvantages:**
- Proposals that are never saved are stored; they need an expiry.
- AI07's request service must persist its result.

### Alternative B — The SPA sends the result back to be saved

The SPA keeps the proposed result and sends it with the save request; the back end validates it against the contract and the snapshot.

**Advantages:**
- No change to AI07 and no unsaved proposals stored.

**Disadvantages:**
- A client can change activity times or resources and still produce a valid contract document. The saved plan would no longer be the AI result.

### Alternative C — Check the single Active allocation by reading before writing

Activation reads the Active plans of each pizza and refuses if another one exists.

**Advantages:**
- No extra collection.

**Disadvantages:**
- Two simultaneous activations can both pass the read. The rule would only hold without concurrency.

## 4. Decision

The team adopts **Alternative A**.

### Lifecycle

```
PROPOSED --save--> SAVED --activate--> ACTIVE --replaced--> SUPERSEDED
```

- `POST /api/planning/schedules` (AI07) stores the validated result as a `PROPOSED` plan and returns its identifier. Proposals expire after 24 hours; saved plans never expire.
- Saving is allowed only for a feasible, non-expired proposal whose kitchen revision and timing-rules version are still the active ones. The saved plan records its author and time and never changes afterwards.
- Activation is allowed only for a `SAVED`, non-simulated plan. `SUPERSEDED` plans are kept for history and are never activated.
- Every transition carries the plan version that was read; an outdated version is rejected with `409 STALE_VERSION`.

### Activation checks

In one transaction, the back end:

1. confirms that the plan's kitchen configuration code and revision, and its timing-rules version, are the active ones (`409 PLAN_STALE` otherwise);
2. confirms that every pizza the plan schedules as unstarted is still pending, and that started or completed pizzas match the fixed activities of the plan (`409 PLAN_STALE` otherwise);
3. finds the Active plans that cover any of its pizzas, and refuses if superseding them would leave a pending pizza without allocation (`409 ALLOCATION_WOULD_BE_LOST`);
4. marks those plans `SUPERSEDED`, deletes their allocations, inserts the new allocations and marks the plan `ACTIVE`, recording who activated it, when, and which plans it replaced.

A duplicate allocation reported by the unique index aborts the transaction and is returned as `409 ALLOCATION_CONFLICT`.

### Binding to the kitchen configuration

Each plan stores the kitchen configuration reference and timing-rules version of its snapshot. Execution (BCK16) and playback (WEB10, VIS08) read them from the plan and load the same revision; when it differs from the active one they block and require replanning.

## 5. Rationale

Storing the proposal keeps the saved plan identical to the planning service's result, which is what BCK14 requires. A unique index is the only way to keep one Active allocation per pizza under concurrent activations, and it follows the approach already accepted for delivery markers in ADR-0026.

## 6. Consequences

### Positive
- Saved and active plans are traceable and tamper-proof from the client.
- The single Active allocation is enforced by the database.
- Replanning (BCK15) can load its baseline from a saved plan, as ADR-0025 anticipated.

### Negative
- AI07's `RequestPreparationScheduleService` now stores its result.
- A new collection of allocations is added, and proposals must expire.
- Activation fails when the kitchen or the queue changed since the snapshot; the Manager must request a new schedule.
