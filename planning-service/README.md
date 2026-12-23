# AI Planning Service

This directory contains the AI Planning Service for the LaPrizza Information System, developed using **SWI-Prolog**.

The service provides the Bill of Materials (AI01) and Requirements Planning (AI02), communicating with the Backend API through HTTP/JSON.

## Structure

- `src/http/` — Inbound calculation handlers, HTTP adapter for reading AI06 snapshots, and service wiring.
- `src/application/` — Use cases for BOM and requirements planning. The two use cases accept a snapshot reader predicate, which tests can replace with an in-memory implementation.
- `src/knowledge/` — Knowledge base: `knowledge_base.pl` builds the planning facts (forecasts, BOM, stock, deliveries, offers) of one request from the back-end data. There are no fixed facts in the repository and nothing is kept between requests.
- `src/rules/` — Planning rules: BOM expansion, daily planning, supplier selection and diagnostics.
- `src/scheduling/` — Pizza assembly and cooking scheduling (AI07): durations, the shared serial decoder, the table objectives, the baseline and the exhaustive search, and the comparison of a revised schedule with the previous one (AI08). See [Pizza scheduling](#pizza-scheduling-ai07).
- `demo/` — Console demonstration of the class examples (`manage_stock/4`, `buy/5`) with the same rules.

## Running

Requires SWI-Prolog 9 or later (CI and the Docker image use 10.0.2).

Configuration is read from environment variables (see [`.env.example`](.env.example)). For local runs, an optional `planning-service/.env` file can provide them; variables already set in the environment take precedence. `.env` is not versioned.

```bash
cd planning-service
cp .env.example .env                   # optional, local only
swipl src/main.pl                      # port 8000
PLANNING_PORT=9000 swipl src/main.pl   # another port
curl http://localhost:8000/health
```

### Docker

The service is part of `infra/docker-compose.yml` as `planning`. The backend reaches it at `http://planning:8000` on the Compose network and authenticates with `PLANNING_SERVICE_TOKEN` (AA08). Prolog uses `BACKEND_SERVICE_TOKEN` for its requests to `BACKEND_BASE_URL=http://backend:3000`.

```bash
docker build -t laprizza-planning planning-service
docker run --rm -p 127.0.0.1:8000:8000 -e BACKEND_BASE_URL=http://host.docker.internal:3000 -e PLANNING_SERVICE_TOKEN=... laprizza-planning
```

Endpoints (contract: [AI05](../docs/user-stories/AI/AI05/README.md)):

| Endpoint | Status |
|---|---|
| `GET /health` | implemented |
| `POST /bom` | Hierarchical BOM and stock requirements for pizza orders (AI01), coordinated by `src/application/calculate_bom.pl`. Body `{"scenarioId": "...", "orderIds": [...]}`. |
| `POST /planning` | Requirements planning (AI02), coordinated by `src/application/plan_requirements.pl`. Body `{"forecastId": "...", "referenceDate": "YYYY-MM-DD"}`. |
| `POST /schedule` | Pizza assembly and cooking schedule (AI07), coordinated by `src/application/schedule_pizzas.pl`. Body `{"contractVersion": "laprizza.preparation-planning/v1", "snapshotId": "PIS-...", "algorithm": {"id": "BASELINE"\|"EXHAUSTIVE"}, "computationBudget": {"maxMillis": 10000, "maxItems": 8}}`. The snapshot is read once with `GET /api/planning/schedule-inputs/{snapshotId}` (`BACKEND_SCHEDULE_INPUTS_PATH` overrides the path). Errors carry the specific code: `SNAPSHOT_ID_REQUIRED`, `UNKNOWN_ALGORITHM`, `COMPUTATION_BUDGET_REQUIRED` (400), `INPUT_SNAPSHOT_NOT_FOUND` (404), `SEARCH_BUDGET_EXCEEDED`, `DOUGH_UNITS_MISSING`, `COMPONENT_TYPE_ROLE_MISSING`, `KITCHEN_RESOURCE_MISSING` (422), `BACKEND_UNAVAILABLE` (503). With an optional `"baseline"` (a previous result), the result also carries a `revision` comparing both plans over the same groups (AI08, `src/scheduling/revision.pl`); an invalid baseline returns `INVALID_BASELINE` (400). |

The service follows the **pull model** (AI05, AI06). The backend sends the calculation reference and parameters. For either calculation the use case reads the snapshot through the predicate configured in `server.pl`. The HTTP adapter calls `GET /api/planning/{dataset}` with `Authorization: Bearer <BACKEND_SERVICE_TOKEN>` and verifies that the datasets have the same `snapshotId`.

Configuration (environment variables, or a `planning-service/.env` file for local runs; see `.env.example`; in Docker they come from `infra/docker-compose.yml`):

| Variable | Meaning |
|---|---|
| `PLANNING_PORT` | HTTP port (default 8000) |
| `BACKEND_BASE_URL` | Backend address, e.g. `http://localhost:3000` (Compose: `http://backend:3000`) |
| `BACKEND_SERVICE_TOKEN` | Service token used to read the planning data from the backend; must be the same as in the backend |
| `PLANNING_SERVICE_TOKEN` | Token the backend must send (`Authorization: Bearer …`) to `/bom`, `/planning` and `/schedule` (AA08); must be the same as in the backend and different from `BACKEND_SERVICE_TOKEN`. Without it those endpoints answer `503 SERVICE_TOKEN_NOT_CONFIGURED`; a missing or wrong token gets `401 UNAUTHORIZED`. `/health` is public. |

### Demonstration scenarios

AI01 (details and expected results: [AI01 README](../docs/user-stories/AI/AI01/README.md)): the scenario is either a demonstration scenario or a BOM calculation stored by the back end for orders on the actual catalogue (`POST /api/bom-calculations`, where `scenarioId` is the calculation id). Prolog reads the orders, the BOM and stock from the back-end snapshot, uses aggregate stock first, expands only the missing part of internally produced aggregates and replenishes purchased aggregates directly. Invalid data is explained in `problems` (`src/rules/bom_diagnostics.pl`: `UNKNOWN_ITEM`, `INCOMPLETE_RECIPE`, `CYCLIC_RECIPE`, `INVALID_QUANTITY`, ...). An unknown scenario or order returns 404; invalid or inconsistent BOM data returns 422.

Enable `PLANNING_DEMO_ENABLED=true` in the back end to use the simulated inputs. For `POST /api/planning/calculations/bom`, use `{"scenarioId":"bom-demo","orderIds":["demo-order-001"]}`. The default scenario `forecast-001` uses the same order: ten medium pizzas, four dough units in stock, and replenishment of 600 flour and 800 cheese stock units. Use `bom-sufficient` for the same order with enough ingredients in stock, `bom-pizzeria` (orders `order-lunch`, sufficient, and `order-dinner`, insufficient) for the full pizzeria, and `bom-invalid-cycle` / `bom-invalid-incomplete` for rejected data.

For AI02, `forecast-pizzeria` is the realistic scenario: four days of forecast on the recipes and stock of `bom-pizzeria`, with three suppliers for every purchased item (flours, cheeses, meats, vegetables, pantry), different packages and prices, local suppliers that deliver the next day and a cheaper wholesaler that delivers in three days, enough capacity for the others to cover any one supplier that runs out of stock, and one offer without a supply limit. `POST /api/planning/calculations/requirements` with `{"forecastId":"forecast-pizzeria","referenceDate":"2026-11-20"}`.

Console demonstration (no back end needed):

```bash
swipl planning-service/demo/manage_stock.pl
?- manage_stock(60, briefcase, LWS, LOS).
?- buy(ham, 9000, LBuy, LAfterBuy, WMiss).
```

The same rules on the pizzeria data (`bom-pizzeria` and `forecast-pizzeria`):

```bash
swipl planning-service/demo/pizzeria.pl
?- catalogo.                              % pizzas, doughs, sauce and ingredients
?- encomenda(10, margherita_m, LWS, LOS). % BOM in the format of manage_stock/4
?- fornecedores(mozzarella).              % offers of one ingredient
?- plano.                                 % four-day purchase plan
?- rutura('grossista-total').             % the same plan with that supplier out of stock
```

`forecast-001` has three simulated suppliers per material in the scenario (flour and cheese), with distinct package sizes, prices and delivery times. Quotations express quantities in the product's stock units. A fractional lead time is applied at the first start-of-day slot on or after arrival, so a delivery after the start of the requirement day cannot cover that day.


## Tests

```bash
# from the repository root, as the CI does
swipl -q -s planning-service/test/server_test.pl -g run_tests -t halt
```

The CI runs every `planning-service/test/*_test.pl` file.

## Architecture

For architectural details, see:

- [Container View](../docs/architecture/views/03-container.md)
- [Module Decomposition View](../docs/architecture/views/05-module-decomposition.md)
- [Module Uses View](../docs/architecture/views/06-module-uses.md)
- [AI Planning Service Component View](../docs/architecture/views/ai-planning-service-view.md)
- [Planning Management Domain Model](../docs/domain/planning-management.md)
- [ADR 0013 — AI Planning Service](../docs/architecture/adr/0013-ai-planning-service.md)

## Pizza scheduling (AI07)

The scheduling modules work on a planning input snapshot in the shared contract `laprizza.preparation-planning/v1` ([schema and example](../docs/contracts/), [ADR-0025](../docs/architecture/adr/0025-preparation-planning-contract.md)). They never read MongoDB or change orders, executions or stock. The model, its restrictions and the demonstration scenarios are described in the [AI07 documentation](../docs/user-stories/AI/AI07/README.md).

| Module | Predicates | Role |
|---|---|---|
| `scheduling/durations.pl` | `pizza_durations(+Pizza, +Rules, -Assembly, -Cooking)` | Assembly and cooking seconds from the timing rules and the pizza's BOM entries |
| `scheduling/instance.pl` | `build_instance(+Snapshot, -Instance)` | Validated, normalized instance: resources, blocking intervals, pending, in-progress and completed pizzas, groups |
| `scheduling/decoder.pl` | `decode(+Instance, +Sequence, -Schedule)` | Shared serial decoder with insertion into idle periods and readiness alignment |
| `scheduling/objective.pl` | `table_metrics/3`, `objective_key/2`, `key_value/2`, `makespan/2` | Waiting time and readiness gap per table, lexicographic key |
| `scheduling/baseline.pl` | `baseline_sequence(+Instance, -Sequence)` | Confirmation time, then acceptance sequence |
| `scheduling/search_exhaustive.pl` | `best_sequence(+Instance, +budget(MaxItems, MaxMillis), -Best, -Stats)` | Every permutation, streamed, within the budget |
| `scheduling/schedule.pl` | `schedule_snapshot(+Snapshot, +Request, -Result)` | Runs an algorithm and builds the contract result |

**Contract for other algorithms (AI10, AI12).** An algorithm only chooses a sequence of the pending pizzas, `Instance.pending` items in any order, and evaluates it with `decode/3`, `table_metrics/3` and `objective_key/2` (or `key_value/2` for a single comparable integer). It must not change durations or resources. A new algorithm is added as a clause of `schedule:sequence/6` with its name, search-space description and optimality claim.

Console example:

```prolog
?- use_module(library(json)), use_module('src/scheduling/schedule').
?- open('../docs/contracts/preparation-planning-v1.example.json', read, S),
   json_read_dict(S, Doc), close(S),
   get_dict(input, Doc, Input), get_dict(request, Doc, Request),
   schedule_snapshot(Input, Request, Result),
   get_dict(objectives, Result, Objectives).
```

Tests: `for t in test/schedule_*_test.pl; do swipl -q -s "$t" -g run_tests -t halt; done`.

