# ADR-0035: Preparation Plan Amendments and Confirmed Supersession

**Status:** Proposed
**Decision Scope:** Application Services, Audit and Concurrency of Preparation Plans

## 1. Context and Problem

BCK14 ([ADR-0034](0034-preparation-plan-lifecycle.md)) stores proposals, saves them and activates them, superseding the Active plans that cover the same pizzas. AI08 recalculates the unstarted work of a previous result (the *baseline*) and returns a `revision` comparing both plans. BCK15 adds controlled amendments:

- "List pending pizza items without an Active plan. Allow regeneration for a selected horizon and explain which saved plans would be superseded."
- "Allow authorized changes to constraints or resource availability for unstarted activities only. Submit them to AI for recalculation or validation of sequence and durations, checking dependencies and resource capacity before confirming a revised plan."
- "Preview differences and obtain explicit confirmation before superseding plans; record author, reason, timestamp and old/new values."
- "Use version checks to reject conflicting updates. Never rewrite completed work or silently restart in-progress activities."

Three questions must be answered:

1. Where the baseline of a revision comes from.
2. What "explicit confirmation" means to the back end, so that a Manager never supersedes a plan they did not see.
3. Where the old and new values of an amendment are recorded.

## 2. Decision Drivers

- A revision must be compared with the plan that is really Active, not with a copy sent by a client.
- The plans a Manager confirmed to supersede must be the plans that are superseded, even if another Manager activated a plan in the meantime.
- The audit record must be written in the same transaction as the supersession, so neither can exist without the other.
- Completed and in-progress work must never be moved by an amendment.
- No new technology; reuse the AI07/AI08 contract, the BCK13 availability changes and the BCK14 transaction.

## 3. Considered Alternatives

### Alternative A — Server-side baseline, confirmation by echoing the superseded plans, amendment stored in the activated plan

- `POST /api/preparation-plans/{planId}/revisions` takes an **Active** plan, uses its stored result as the AI08 baseline and stores the answer as a Proposed plan that records `revisionOf`.
- `GET /api/preparation-plans/{planId}/impact` previews an activation: the Active plans it would supersede, the per-pizza old/new allocations, and what would block it.
- The activation request of a replacement must carry `supersedes` (the plan identifiers shown in the preview) and a `reason`. When the plans that would really be superseded differ, activation is refused with `409 SUPERSESSION_NOT_CONFIRMED`.
- The activated plan stores an `amendment` with author, time, reason, superseded plans and the old/new values of every changed pizza.

### Alternative B — Baseline sent by the SPA (AI08 `baseline` body)

This already works for AI08 previews. But the SPA could send an old or edited result, so the revision would not be compared with the Active plan.

### Alternative C — Separate amendment collection

A `planamendments` collection would allow amendment queries without loading plans. It adds a repository and a second write in the activation transaction for data that is only read with its plan.

### Alternative D — A boolean `confirmed: true`

It proves nothing: a client that sends it always would supersede plans the Manager never saw.

## 4. Decision

**Alternative A.**

- **Baseline.** `RequestPlanRevisionService` loads the Active plan and passes its result to `RequestPreparationScheduleService` as the baseline. AI08 checks that the baseline snapshot exists and returns the `revision`. The new Proposed plan records `revisionOf`. Only Active plans are revised (`409 PLAN_NOT_ACTIVE`).
- **Constraints.** The constraints that can change are the ones the back end already versions:
  - resource availability, through BCK13 availability changes;
  - timing rules, through BCK13 timing-rules versions.

  The revision recalculates unstarted work only. AI08 keeps the recorded activities `fixed`.
- **Explicit confirmation.** When an activation supersedes Active plans:
  - the request must list exactly those plans in `supersedes` (the set from `/impact`);
  - the request must give a non-empty `reason` (`400` otherwise).
  - The check runs inside the activation transaction. When another activation changed the Active plans after the preview, it fails with `409 SUPERSESSION_NOT_CONFIRMED`, and the Manager previews again.
  - An activation that supersedes nothing (the first plan, or plans for missing work) needs neither field.
- **Started work.** The BCK14 checks already refuse:
  - a plan that schedules a started or completed pizza as unstarted (`PLAN_STALE`);
  - a replacement that drops a pizza that is not completed (`ALLOCATION_WOULD_BE_LOST`).

  So an amendment can neither restart in-progress work nor rewrite completed work.
- **Audit.** `PreparationPlan.changesFrom(replacedPlans)` computes, for every pizza:
  - the old and new allocation (plan, employee, oven, slot, start and end as absolute times, from each plan's `planOrigin`);
  - the change: `ADDED`, `REMOVED`, `REASSIGNED`, `RESCHEDULED` (unchanged pizzas are left out).

  Activation stores `{reason, supersedes, changes}` with `activatedBy` and `activatedAt` in the activated plan, in the same transaction.
- **Missing work.** `GET /api/preparation-plans/missing-work` lists pending and in-progress pizzas that have no Active allocation, read from the allocation collection of ADR-0034.

## 5. Consequences

### Positive

- Revisions are always compared with the real Active plan.
- A Manager can only supersede the plans they previewed. Concurrent changes are rejected, never applied silently.
- The amendment and the supersession are atomic. The history of a pizza can be followed from plan to plan.
- No new collection, technology or AI contract change.

### Negative

- The activation request of a replacement is longer (`supersedes`, `reason`). The BCK14 Postman collection is updated accordingly.
- Amendments are read through their plan, not queried on their own.

## 6. Related

- [ADR-0025](0025-preparation-planning-contract.md): AI07/AI08 contract and baseline.
- [ADR-0026](0026-operational-write-consistency.md): optimistic versions of operational writes.
- [ADR-0034](0034-preparation-plan-lifecycle.md): lifecycle, single Active allocation, activation transaction.
