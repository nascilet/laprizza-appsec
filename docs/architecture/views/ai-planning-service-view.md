# AI Planning Service — Component View

## 1. Purpose

This view refines the SWI-Prolog container for AI01, AI02, AI05, AI06 and AI07. It describes how the service receives calculation and scheduling requests, retrieves a planning snapshot from the Backend API, and applies material planning rules or the pizza scheduling model to that snapshot. The Express side of the integration and the concepts used by the Prolog rules are covered in separate documents. [Backend Planning and Optimization View](backend-planning-optimization-view.md) · [Planning Management Domain Model](../../domain/planning-management.md)

## 2. Primary Presentation

The C4 component diagram shows the components within the AI Planning Service and the calls they make during a calculation. The Backend API initiates calculations and supplies the captured datasets.

![AI Planning Service components](../diagrams/svg/ai_planning_service_component.svg)

**PlantUML source** [ai_planning_service_component.puml](../diagrams/puml/ai_planning_service_component.puml)

## 3. Element Catalog

### 3.1 Components and Responsibilities

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Calculation API** | SWI-Prolog HTTP / JSON | Registers `/health`, `/bom`, `/planning` and `/schedule` in `server.pl`. The handlers parse and validate input and translate outcomes and errors into JSON and HTTP status codes. |
| **Planning Calculations** | Prolog use cases | Coordinates snapshot retrieval, fact construction, diagnostics and result calculation. `application/calculate_bom.pl` exposes `bom_calculate/3` and `application/plan_requirements.pl` exposes `plan_requirements/4`. |
| **Pizza Scheduling** | Prolog use case | `application/schedule_pizzas.pl` reads the planning input snapshot, validates it, runs the selected algorithm within its budget and builds the contract v1 result (AI07). |
| **Backend Data Adapter** | SWI-Prolog HTTP client | `planning_backend_client.pl` retrieves the six datasets with the service token, checks that they share a `snapshotId`, and normalizes units before returning the snapshot. For scheduling, it reads one planning input snapshot by its identifier. |
| **Planning Knowledge** | Prolog predicates | `knowledge_base.pl` translates a normalized snapshot into Prolog facts scoped to the current calculation. |
| **Material Planning Rules** | Prolog predicates | Expands assemblies, carries hypothetical balances across days and selects suppliers. |
| **Scheduling Model** | Prolog predicates | `scheduling/durations.pl` calculates assembly and cooking durations from the timing rules; `scheduling/decoder.pl` turns a pizza sequence into a feasible two-stage schedule; `scheduling/objective.pl` calculates the table waiting times, readiness gaps and their lexicographic comparison; `scheduling/revision.pl` compares a revised schedule with the previous one over the same groups (AI08). |
| **Scheduling Algorithms** | Prolog predicates | `scheduling/baseline.pl` and `scheduling/search_exhaustive.pl` (AI07), and the AI12 heuristics, all over the same decoder and objective. |

### 3.2 External Elements

| External Element | Technology / Type | Interaction |
|---|---|---|
| **Backend API** | Node.js / Express | Starts calculations and schedules, provides the captured planning data and planning input snapshots, and stores outcomes for persisted runs. |

### 3.3 Relationships and Dependencies

| Source | Destination | Relationship |
|---|---|---|
| Backend API | Calculation API | Starts a calculation with `POST /bom` or `POST /planning`. |
| Calculation API | Planning Calculations | Invokes the corresponding use case with the configured snapshot reader. |
| Planning Calculations | Backend Data Adapter | Requests a normalized snapshot through the injected reader predicate. |
| Backend Data Adapter | Backend API | Reads the six captured datasets via `GET /api/planning/{dataset}` and planning input snapshots via `GET /api/planning/schedule-inputs/{snapshotId}`, using the service token. |
| Backend API | Calculation API | Starts a schedule with `POST /schedule`. Calculation and scheduling requests carry `PLANNING_SERVICE_TOKEN` (AA08). |
| Calculation API | Pizza Scheduling | Invokes scheduling with the configured snapshot reader. |
| Pizza Scheduling | Scheduling Algorithms | Runs the selected algorithm within the computation budget. |
| Scheduling Algorithms | Scheduling Model | Decode and evaluate candidate pizza sequences. |
| Planning Calculations | Planning Knowledge | Passes the normalized snapshot to build request-local facts. |
| Planning Calculations | Material Planning Rules | Passes the facts to evaluate material requirements and supplier proposals. |

### 3.4 Provided and Required Interfaces

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Calculation API** | Health and calculation HTTP endpoints | Calculation use cases and the configured snapshot reader |
| **Planning Calculations** | Bill of materials and requirements-planning use cases | Snapshot reader, fact construction and material planning predicates |
| **Backend Data Adapter** | `fetch_planning_snapshot/2` and `fetch_schedule_inputs/2`, the HTTP implementations of the snapshot reader contract | Read-only dataset and snapshot endpoints and service token |
| **Planning Knowledge** | `build_knowledge_base/2` to construct facts for a calculation | Normalized planning snapshot |
| **Material Planning Rules** | Bill of materials, daily requirements and supplier-selection predicates | Planning facts supplied by the use case |
| **Pizza Scheduling** | `schedule_pizzas/3` | Snapshot reader (`fetch_schedule_inputs/2`), `schedule_snapshot/3` |
| **Scheduling Model** | Duration, decoder and objective predicates, shared by every algorithm | Normalized planning input snapshot |
| **Scheduling Algorithms** | Baseline, exhaustive and heuristic sequence selection | Scheduling model |

## 4. Architectural Decisions and Constraints

### 4.1 Separation of Responsibilities and Dependency Inversion

The components follow the single responsibility principle. HTTP handlers own transport, use cases coordinate calculations, and rule modules derive requirements and proposals. The snapshot reader applies interface segregation by exposing a single operation that takes a calculation input reference and returns a normalized snapshot. Endpoint paths, headers and credentials belong to the HTTP adapter.

When `server.pl` registers the routes, it binds `planning_backend_client:fetch_planning_snapshot/2` to both calculation handlers. Each handler passes the predicate as an argument to its use case. The use case calls the reader when it needs a snapshot. Tests can inject a reader that returns an in-memory snapshot.

### 4.2 Calculation Flow and Snapshot Consistency

1. The SPA calls the Backend API with the Manager session and the required CSRF token. The backend uses its planning port and HTTP adapter to send the run reference or demo scenario and the calculation parameters to the service.
2. The use case obtains its snapshot through the configured reader. The six datasets come from a saved calculation, a saved execution or a configured demo. A mismatched `snapshotId` stops the calculation.
3. The use case builds and validates the facts, then applies the rules. The calculation handler returns JSON. The backend maps errors and stores the outcome for a persisted run.

The [backend dataset builder](../../../backend/src/application/planningExecution/buildPlanningDatasets.js) uses `<productId>_<pizzaSizeCode>` for a pizza size variant and `<productId>:sale` when a direct sale requires a stock quantity other than one unit. `itemUnits` specifies the unit for each item. The reader uses it to normalize explicit quantities, and the BOM use case uses it to label output quantities. When present, `offerId` connects a purchase proposal to the captured offer that produced it. [Offer mapping](../../../backend/src/application/supplier/SupplierScenarioPlanningAssembler.js) · [Proposal traceability](../../../planning-service/src/rules/offer_identity.pl)

### 4.3 Pizza Scheduling

Scheduling follows the same flow with a single immutable planning input snapshot captured by the backend ([ADR-0025](../adr/0025-preparation-planning-contract.md)). The request, the snapshot and the result follow the shared contract `laprizza.preparation-planning/v1` in [docs/contracts](../../contracts/). Every algorithm uses the same scheduling model: it proposes a pizza sequence, the decoder turns it into a feasible schedule, and the objective ranks schedules by total table waiting time and then by total readiness gap. The model and its restrictions are described in the [AI07 documentation](../../user-stories/AI/AI07/README.md).

Scheduling never changes orders, executions or stock. The result is returned to the backend as a proposed schedule; saving and activating it is a backend responsibility (BCK14).

### 4.4 Access Control and Data Ownership

In Compose, the SWI-Prolog port stays inside the service network. In addition, the calculation and scheduling handlers require the back end's own service identity, `PLANNING_SERVICE_TOKEN` (`http/service_auth.pl`, AA08, [ADR-0033](../adr/0033-operational-permissions-and-service-identities.md)); `/health` stays public. The Backend API enforces user authorization, and the outgoing Prolog dataset requests use the AI06 service token (`BACKEND_SERVICE_TOKEN`), a different secret. Source data and authorized stock changes remain the backend's responsibility.

The interface documentation covers the calculation and dataset endpoints. The API decision records JSON as the representation in use and describes when content negotiation could be considered. [AI05 contract](../../user-stories/AI/AI05/README.md) · [OpenAPI](../../../backend/openapi.yaml) · [API communication ADR](../adr/0004-api-communication.md)

### 4.5 Verification

The use-case tests substitute the snapshot reader and call the Prolog application directly. The integration tests exercise authenticated data retrieval and inconsistent datasets. Separate test suites exercise BOM and requirements-planning rules in isolation. [Use-case tests](../../../planning-service/test/planning_use_cases_test.pl) · [AI06 integration tests](../../../planning-service/test/pull_errors_http_test.pl) · [BOM tests](../../../planning-service/test/hierarchical_bom_test.pl) · [Requirements-planning tests](../../../planning-service/test/hierarchical_integrated_planning_test.pl)

Calculation examples and evidence are available in the project report. [AI04 report](../../user-stories/AI/AI04/report.md)

## 5. Related Documentation

- [Container View](03-container.md)
- [Backend Planning and Optimization Component View](backend-planning-optimization-view.md)
- [Planning Management Domain Model](../../domain/planning-management.md)
- [Forecast Execution Sequence](../../user-stories/WEB/WEB07/diagrams/puml/sequence-diagram-execution.puml)
- [Context Map](../../domain/context-map.md)
