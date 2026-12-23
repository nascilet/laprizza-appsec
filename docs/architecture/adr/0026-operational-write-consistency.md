# ADR-0026: Operational Write Consistency, Idempotency and Single-Writer Modules

**Status:** Accepted

**Decision Scope:** Persistence, Data Consistency, and Module Boundaries

## 1. Context and Problem

Sprint 3 introduces operational writes on customer orders and kitchen work that must remain correct under concurrent requests and client retries:

- BCK12 requires delivery markers to be reserved atomically, "including simultaneous submissions", and states that "retries must not duplicate the order or reset its confirmation time" and that "feed polling or retries must not enqueue a pizza twice".
- BCK16 requires preventing "multiple active executions for the same pizza".
- BCK17 requires handling "repeated events idempotently" and rejecting "stale or conflicting transitions".
- BCK18 requires the delivery marker to be released "atomically" when every pizza of the order is complete.
- ENG04 and ARC06 require that no business effect is duplicated across services.

The back end already uses MongoDB transactions in a few services, optimistic concurrency in some repositories, and an atomic claim for BOM consumption, but there is no common policy for operational writes.

These writes also cross module boundaries developed in parallel by different team members: preparation execution (BCK16–BCK18) changes the state of orders and pizzas owned by the ordering module (BCK12). Without explicit rules, two modules could update the same documents with different assumptions.

## 2. Decision Drivers

- Guarantee correctness under concurrent requests and client retries.
- Release delivery markers atomically with order completion.
- Define clear data ownership between modules developed in parallel.
- Reuse the existing MongoDB replica set (ADR-0020) without new infrastructure.
- Keep the rules testable with the in-memory replica set used by the back-end tests (ADR-0009).
- Respect the domain model, in which preparation work references an order instead of living inside it.

## 3. Considered Alternatives

### Alternative A — Multi-Document Transactions, Single-Writer Modules and Explicit Idempotency

Wrap each transition that touches several aggregates in a MongoDB transaction, give each collection a single owning module, enforce uniqueness through database indexes, and make submissions idempotent with a client-provided key.

**Advantages:**
- Uses the existing replica set.
- Provides real atomicity for marker reservation and release.
- Keeps each rule local to one module and verifiable through concurrent tests.

**Disadvantages:**
- Shared counters serialize concurrent submissions.
- Services that take part in larger transitions must accept the caller's transaction.

### Alternative B — Single Large Order Aggregate

Store pizzas and their executions inside the order document, so that every change is a single-document update.

**Advantages:**
- Atomic updates without multi-document transactions.

**Disadvantages:**
- Every pizza update rewrites the whole order, creating version contention between pizzas of the same order.
- Couples the ordering, planning, and execution modules to one aggregate.
- Contradicts the domain model, which keeps preparation work outside the order.

### Alternative C — Eventual Consistency with Events

Publish domain events and update dependent data asynchronously, for example through an outbox.

**Advantages:**
- Loose coupling between modules.

**Disadvantages:**
- Requires new infrastructure.
- Introduces inconsistency windows in which a marker may remain assigned after its order is complete, while BCK18 requires an atomic release.
- Adds complexity that no requirement justifies.

### Alternative D — Application-Level Locks

Mark documents as locked during updates, with an expiry time.

**Advantages:**
- Simple to understand.

**Disadvantages:**
- Locks may remain after crashes.
- Reimplements guarantees already provided by database transactions.

## 4. Decision

The team adopts **multi-document transactions, single-writer modules, and explicit idempotency**.

### Data Ownership

The ordering module is the only writer of orders, pizza work items, and delivery marker assignments. Other modules change them only through the ordering module's application services, which accept the caller's transaction so that their own records and the ordering changes are committed together.

### Transactions

Every transition that changes more than one aggregate must run in a single transaction, in particular:

- order submission: order, delivery marker assignment, queued pizzas, and acceptance sequence;
- pizza completion: pizza work item, order readiness, and marker release.

### Uniqueness

Uniqueness must be enforced by database indexes rather than by a prior read. A unique partial index on the marker code, restricted to active assignments, allows at most one active assignment per marker, including under simultaneous submissions. A duplicate key must be reported as a `409 Conflict` with a stable code.

### Idempotent Submission

The SPA generates an `Idempotency-Key` for each draft and sends it with the submission. The order stores the client scope (account or guest), the key, and a fingerprint of the request, with a unique index on scope and key.

The idempotency check must run before the marker is reserved, so that a retry never conflicts with its own reservation. Repeating the same request returns the accepted order with its original confirmation time. Reusing the key with a different request is rejected. When concurrent retries race, the losing request returns the order accepted by the winning one.

### Concurrency and Sequences

Orders, pizza work items, and marker assignments carry an explicit version. Updates apply only to the version that was read, and a stale update is rejected with a conflict.

Order numbers and pizza acceptance sequences are obtained from atomic counters inside the submission transaction, so an aborted attempt does not consume them. The confirmation time is read after the sequence is reserved, so that confirmation times and acceptance sequences follow the same order.

### Preparation Feed

Pizza work items are created only when a submission is accepted. Reading the preparation feed has no side effects and supports resuming after the last received acceptance sequence.

Planning (BCK14, AI07) selects complete order groups, including completed and in-progress pizzas. The feed must therefore also offer the complete groups of the orders that are not yet ready. No push channel is required in Sprint 3.

### Manual Marker Release

A Manager may release a marker held by an order that will not complete, providing a mandatory reason. The assignment is kept in history.

## 5. Rationale

The replica set required for transactions is already part of the deployment, so atomicity can be obtained without new infrastructure.

Single-writer modules keep each invariant in one place and make the contract between ordering and execution explicit, which is essential when the user stories are implemented by different team members.

Database indexes are the only reliable way to guarantee uniqueness under concurrency: a read followed by a write cannot prevent two simultaneous submissions from reserving the same marker.

Checking idempotency before reserving the marker prevents a retry from being rejected because of its own earlier reservation, which would otherwise be indistinguishable from a real conflict.

Keeping pizzas outside the order follows the domain model and avoids contention between updates of different pizzas of the same order.

## 6. Consequences

### Positive

- Atomicity and idempotency requirements become verifiable through concurrent tests.
- Retries never duplicate orders, reservations, or queue entries.
- Modules owned by different team members interact through explicit service contracts.
- Markers are released in the same transaction that completes their order.

### Negative and Risks

- Shared counters serialize submissions, which is acceptable at the project's scale.
- Services that take part in larger transitions must forward an optional transaction.
- Tests covering these transitions require an in-memory replica set.
- If another module writes directly to the ordering collections, the invariants are lost; code review must keep these writes behind the ordering services.

## 7. Architectural Impact

The ordering module becomes the owner of three new collections: orders, pizza work items, and delivery marker assignments.

The execution user stories (BCK16–BCK18) must use the ordering services to start and complete pizzas instead of accessing those collections.

The `TransactionManager` port becomes part of the contract of every operational transition that spans several aggregates.

The API contract gains the `Idempotency-Key` header for order submission and stable conflict codes for marker, idempotency, transition, and version conflicts.

## 8. Validation

The implementation must demonstrate that:

- Of several simultaneous submissions with the same marker, exactly one is accepted and the others receive a marker-in-use conflict.
- Simultaneous retries of one submission create a single order, a single reservation, and a single queue entry per pizza, all with the same confirmation time.
- A retry with the same key and a different request is rejected.
- A failed submission leaves no reservation behind.
- A marker is released only when the last pizza of its order is completed, in the same transaction.
- Reusing a released marker creates a new assignment linked to the new order.
- Reading the preparation feed repeatedly never creates queue entries.
- The open-groups view returns every pizza of the orders that are not ready, including completed ones.
