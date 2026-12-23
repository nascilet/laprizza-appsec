# ADR-0036: SPA Plan Timeline, Contract Check and Playback Clock

**Status:** Proposed
**Decision Scope:** Web Application (Angular SPA): Planning Data, Plan Timeline and Viewer Integration

## 1. Context and Problem

WEB11 connects planning inputs, AI results and the kitchen viewer in the SPA:

- "Consume the versioned JSON planning contract [...] Display plan/snapshot identifiers, selected algorithm and parameters, units/time origin, feasibility and diagnostics."
- "Express differential plan timings as start/end offsets in seconds from one explicit plan origin, shared by every activity and resource. [...] Offsets are not delays relative to the preceding pizza: overlapping intervals represent parallel work."
- "Check the received contract and scene mappings before playback [...] reject incompatible or incomplete results and show a clear error/stale state rather than inventing defaults."
- "Apply one visible playback speed factor and shared simulation clock. Acceleration must not alter planning inputs, stored results, original time units, objective values or operational timestamps."
- "Prolog calculates the durations; the Web application and viewer must not recalculate them, impose FIFO, or substitute fixed baking times."

WEB09 owns the planning workspace: method choice, comparisons, and saving and activating plans. WEB10 owns the 3D viewer integration. WEB11 must give both of them one consistent view of a plan without repeating the planner's work.

The Manager also needs to see the inputs of a plan, but the snapshot endpoint (`/api/planning/schedule-inputs/{id}`) accepts only the planning service token.

## 2. Decision Drivers

- The SPA displays and plays the planner's result; it never schedules, recalculates durations or orders activities itself.
- A result that the SPA cannot play faithfully must be refused visibly, never repaired with defaults.
- One clock drives every view (timeline, viewer), so the views cannot drift apart.
- The playback speed changes nothing but how fast the clock runs.
- The Manager reads the inputs through a session and a permission, not the service token.

## 3. Considered Alternatives

### Alternative A: pure TypeScript planning domain in the SPA, one clock, a port for the viewer

- `plan-timeline.ts` turns a contract result into lanes (one per resource) of intervals in offsets from the plan origin, with absolute times derived from that origin. It keeps the planner's durations, slots and dependencies as they are.
- `checkPlayback(result, inputs)` lists the problems that forbid playback: unsupported contract, missing origin, non-positive durations, `end − start ≠ duration`, unknown or late dependencies, and, with the inputs, another snapshot, unknown pizzas or resources and oven slots outside the oven capacity. The SPA refuses playback when the list is not empty.
- `PlaybackClock` is pure: plan offset = start offset + real elapsed time × speed. Pausing, seeking and changing the speed never touch the plan.
- `PlanPlaybackSink` is the port through which the viewer (WEB10) receives a frame: the offset, the simulation flag and the activities active at that instant.
- The back end exposes `GET /api/preparation-plans/{planId}/inputs` (`MANAGE_PREPARATION_PLANS`), which returns the snapshot of the plan.

### Alternative B: let each view convert offsets and keep its own timer

Every view would repeat the conversion and drift under acceleration or pausing. The rule "one shared clock" could not be shown.

### Alternative C: a chart or timeline library

It would add a dependency for one horizontal bar view. Libraries also tend to assume sequential tasks and would hide parallel oven work behind their own layout rules.

### Alternative D: give the SPA the planning service token

That would put a service credential in the browser, breaking ADR-0033.

## 4. Decision

**Alternative A.** The timeline is drawn with plain HTML/CSS: bars positioned by offset over the plan's total span, one lane per resource. Oven activities show their slot, so parallel oven intervals stay side by side exactly as planned.

The playback check runs before the play button is enabled:
- The result must satisfy the problems list above.
- When the inputs are available, every pizza and resource must exist in the snapshot.
- When the plan's kitchen revision differs from the active one, the page shows a stale state and does not play it as current.

Simulation status comes from the result and stays visible in the header, the timeline and every playback frame.

## 5. Consequences

### Positive

- The planner's intervals are shown and played without any recalculation. The same conversion serves the timeline, metrics and the viewer.
- Invalid or stale results are refused with explicit reasons.
- The speed factor cannot alter plans, objectives or operational timestamps, because nothing writes to them.
- WEB09 and WEB10 can reuse the models, service, check and clock.

### Negative

- The 3D animation is driven only through the port. Mapping frames to dispensing, conveyor and oven animations is left to WEB10 and VIS.
- The timeline is functional, not a full Gantt editor (editing belongs to WEB09 and BCK15).

## 6. Related

- [ADR-0025](0025-preparation-planning-contract.md): planning contract v1.
- [ADR-0033](0033-operational-permissions-and-service-identities.md): permissions and service identities.
- [ADR-0034](0034-preparation-plan-lifecycle.md) and [ADR-0035](0035-preparation-plan-amendments.md): stored plans and amendments.
