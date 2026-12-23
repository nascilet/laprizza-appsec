# ADR-0038: Preparation Execution Record

**Status:** Proposed
**Decision Scope:** Backend API: Preparation Execution, its Link to the Active Plan and the Ordering Module

## 1. Context and Problem

BCK16 asks for an execution record of each pizza:

- "Create a unique execution identifier referencing the pizza work item and Active plan version, with actual start time and responsible user."
- "Allow only eligible pending work to start; prevent multiple active executions for the same pizza."
- "Record In Progress state and actual resource assignment; flag departures from the saved plan and require a reason."
- "An authenticated operational action starts execution; merely opening the viewer or replaying a plan must not do so."

Constraints that already exist:

- The ordering module is the only writer of pizza work items and orders ([ADR-0026](0026-operational-write-consistency.md)). It offers `StartPizzaWorkItemService`, which accepts the caller's transaction.
- A plan is immutable once saved, and execution requires the kitchen revision of the Active plan ([ADR-0034](0034-preparation-plan-lifecycle.md), BCK14 AC5).
- Changes must be audited at the route ([ADR-0037](0037-audit-trail-and-cross-service-correlation.md)); the `EXECUTION_*` actions are reserved.
- BCK17 (activity progress) and BCK18 (history and completion) will extend the execution later.

## 2. Decision Drivers

- The plan must stay as it was saved: actual work is recorded beside it, never written into it.
- One execution per pizza, also under simultaneous requests.
- The pizza, its order and the execution must change together.
- Starting must be an explicit, authorised action, separate from every read.
- Keep it simple: one new aggregate, no new infrastructure.

## 3. Considered Alternatives

### Alternative A: a `PreparationExecution` aggregate of its own

- A new collection with one document per started pizza: identifier `EXE-<uuid>`, pizza, order, Active plan and its version and kitchen revision, start time, user, planned and actual resources, departures and their reason.
- Uniqueness by a unique index on `workItemId`.
- `StartPreparationExecutionService` runs one transaction: checks the pizza and its Active plan, creates the execution and calls `StartPizzaWorkItemService` with the same transaction and start time.
- One route, `POST /api/preparation-executions`, with `RECORD_PREPARATION_PROGRESS` and `routeGuards.audit` with the action `EXECUTION_STARTED`.

### Alternative B: store the execution in the pizza work item

Fewer documents, but the ordering module would own planning and execution data, against ADR-0026, and BCK17 would add activity records to the same document.

### Alternative C: store the execution in the plan

It breaks the immutability of saved plans (BCK14 AC3) and BCK17 AC3 ("without overwriting the saved plan").

## 4. Decision

**Alternative A.**

- **Eligible work:** the pizza is `PENDING` and covered by exactly one Active plan whose kitchen code and revision are the active ones. Otherwise `409` (`EXECUTION_ALREADY_ACTIVE`, `WORK_NOT_ELIGIBLE`, `NO_ACTIVE_PLAN`, `PLAN_STALE`).
- **Single execution:** the status check refuses the usual case; the unique index refuses simultaneous starts that pass it (`409 EXECUTION_ALREADY_ACTIVE`).
- **Actual resources:** the assembly employee is required; the oven and slot are optional and default to the planned ones. Each must exist in the active kitchen with the right type and slot (`400 RESOURCE_INVALID`).
- **Departures:** every actual resource different from the plan is a departure. Without a reason the start is refused (`400 DEPARTURE_REASON_REQUIRED`, with the departures listed). The difference between planned and actual start time is recorded (`startDelaySeconds`) but does not need a reason: a delay is not a decision of the kitchen, and BCK17/BCK18 report delays.
- **Atomicity:** the pizza (`IN_PROGRESS`), the order (`IN_PREPARATION`) and the execution are written in one transaction, with the same start time.
- **Reads have no side effects:** the plan, queue and kitchen routes used by the viewer and playback never create executions.

## 5. Consequences

### Positive

- The saved plan never changes; plan and actual work can be compared.
- One execution per pizza is guaranteed by the database.
- BCK17 and BCK18 can add activity records and completion to the same aggregate.

### Negative

- `StartPizzaWorkItemService` now accepts the start time, so that the pizza and the execution record the same instant.
- Resource availability (BCK13) is not checked when starting: the plan already respects it, and a departure needs a reason.

## 6. Related

- [ADR-0026](0026-operational-write-consistency.md), [ADR-0034](0034-preparation-plan-lifecycle.md), [ADR-0037](0037-audit-trail-and-cross-service-correlation.md).