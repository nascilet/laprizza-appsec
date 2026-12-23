# ADR-0039: Activity Progress Recording

**Status:** Proposed
**Decision Scope:** Backend API: Activity Progress of a Preparation Execution, Idempotent Events and Viewer Reports

## 1. Context and Problem

BCK17 asks for validated progress of each pizza activity:

- "Record activity start/end, assigned resource, status and actor through authorized APIs; validate chronology and dependencies."
- "Link events to execution and operation identifiers. Handle repeated events idempotently and reject stale or conflicting transitions."
- "Record delays and planned-versus-actual differences without overwriting the saved plan."
- "An explicitly selected operational mode may report transitions from the viewer after authorization; demonstration mode keeps them local."

Constraints that already exist:

- Each pizza has two activities: assembly, then cooking. Once started, an activity runs to completion on the same resource. Assembly uses one employee, and an employee handles one pizza at a time. Cooking uses one oven slot (AI07).
- BCK16 creates one `PreparationExecution` per started pizza, with the Active plan, its version, its kitchen revision and the resources declared at the start ([ADR-0038](0038-preparation-execution-record.md)).
- The saved plan is immutable ([ADR-0034](0034-preparation-plan-lifecycle.md)). Kitchen revisions are immutable and kept (BCK13).
- Changes are audited at the route ([ADR-0037](0037-audit-trail-and-cross-service-correlation.md)). Optimistic versions already protect pizzas and plans (`versionedSave`, `STALE_VERSION`).
- Accelerated playback and demonstrations must not create operational records. Only validated back-end transitions are operational truth.
- BCK18 completes the execution and the pizza after all mandatory activities finish.

## 2. Decision Drivers

- Every reported transition is checked against the activity state, the dependency and the clock.
- A client may repeat a request after a timeout. The repetition must not create a second event, and a different request must never be taken as the first one.
- The plan stays as saved; planned and actual values sit side by side.
- The viewer can never turn playback into operational records by mistake.
- Keep it simple: no new collection, no new infrastructure.

## 3. Considered Alternatives

### Alternative A: activities and events inside the execution aggregate

- The execution keeps its two activities (status, resource, start, end, actor, planned values) and the list of its events.
- Each event has an `operationId` chosen by the client. Uniqueness and the comparison with a repeated request are checked inside the aggregate.
- The execution `version` rejects stale updates (`versionedSave`).
- One route: `POST /api/preparation-executions/{executionId}/activities/{activity}/events`.

### Alternative B: a separate collection of activity events

Events in their own collection, with a unique index on `operationId`. It needs a second write in every transaction and a read model to rebuild the state of each activity. With two activities and a few events per pizza, the aggregate stays small, so the extra collection adds work without benefit.

### Alternative C: update the activity offsets in the plan

The viewer and BCK15 would see real times directly, but it overwrites the saved plan, against AC3 and ADR-0034.

## 4. Decision

**Alternative A.**

- **Transitions:** `START` needs a pending activity; `COMPLETE` needs one in progress (`409 INVALID_TRANSITION`). Cooking starts only after assembly is completed (`409 DEPENDENCY_NOT_MET`).
- **Chronology:** the event time defaults to the server time. It cannot be in the future, assembly cannot start before the execution, cooking cannot start before assembly ended, and an activity cannot end before it starts (`400 CHRONOLOGY_INVALID`).
- **Resources:** when starting, the resource defaults to the one declared when the execution started (BCK16). It must exist, with the right type and slot, in the kitchen revision of the plan, not in the currently active one, so that a pizza already in the kitchen can finish after a configuration change (`400 RESOURCE_INVALID`). An employee or oven slot in use by another pizza is refused (`409 RESOURCE_IN_USE`).
- **Departures:** a resource different from the plan needs a reason, unless the same departure was explained when the execution started (`400 DEPARTURE_REASON_REQUIRED`).
- **Idempotency:** the same `operationId` with the same request returns the recorded execution with `200` and records nothing. With a different request it is refused (`409 OPERATION_ID_REUSED`). The repetition is checked before the version, so a retry after a lost response still succeeds. When two copies arrive together, the one that loses the version check reads the execution again and returns the recorded result.
- **Stale updates:** the client sends the execution `version` it has. A different version is refused (`409 STALE_VERSION`), so two staff members cannot overwrite each other.
- **Planned versus actual:** when an activity starts, its planned resource, slot, start, end and duration are copied from the stored plan of the execution. The response shows the start and end delays, the actual duration, the difference to the planned duration and the resource departures. The plan is only read.
- **Viewer:** a report from the viewer must say `source: VIEWER` and `mode: OPERATIONAL`, and cannot send its own time; the server time is used. Any other mode is refused, so demonstration and playback events stay in the viewer. The same session, CSRF and `RECORD_PREPARATION_PROGRESS` checks apply.
- **Audit:** every report is recorded as `EXECUTION_ACTIVITY_RECORDED` with the activity, the type, the operation and the source.

## 5. Consequences

### Positive

- One document holds the whole story of a pizza; BCK18 can complete it and search it without joins.
- Retries are safe, and conflicting updates are visible to the client.
- The saved plan never changes, and every difference can be explained.

### Negative

- Starting an activity reads the plan and the kitchen revision. Both are small and immutable.
- The resource check reads other executions in the same transaction. Two simultaneous starts on the same resource for different pizzas can both pass; the kitchen sees both pizzas on the same resource in the history. This is accepted in a kitchen with a few staff members.
- The viewer screens that send operational reports belong to the viewer stories; this decision only defines what the back end accepts.

## 6. Related

- [ADR-0026](0026-operational-write-consistency.md), [ADR-0034](0034-preparation-plan-lifecycle.md), [ADR-0037](0037-audit-trail-and-cross-service-correlation.md), [ADR-0038](0038-preparation-execution-record.md).