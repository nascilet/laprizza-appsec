# ADR-0013: Independent SWI-Prolog HTTP Planning Service

**Status:** Accepted  
**Decision Scope:** AI Planning Architecture and Integration  
**Extended by:** [ADR-0025](0025-preparation-planning-contract.md) (immutable planning input snapshot and shared contract for pizza scheduling)

## 1. Context and Problem

LaPrizza requires Prolog-based functionality for Bill of Materials (BOM), stock requirements, Requirements Planning, and supplier selection, as defined in AI01 and AI02.

The main Backend API uses Node.js and Express, while the planning functionality uses SWI-Prolog.

The team must determine how these technologies communicate while preserving architectural boundaries, consistent business information, and clear ownership of persistent restaurant data.

AI05 requires documented REST endpoints for planning operations, while AI06 establishes that the AI module must obtain the business data required for its calculations from Backend API endpoints.

The integration must therefore define how planning requests are initiated, how Prolog retrieves and manages its input data, and how results are returned without directly modifying persistent restaurant information.

## 2. Decision Drivers

- Fulfil the Prolog-based planning requirements defined in AI01 and AI02.
- Satisfy AI05 and AI06 regarding REST service access and backend data retrieval.
- Keep AI reasoning separate from ordinary backend workflows.
- Preserve Clean Architecture dependency boundaries.
- Provide explicit HTTP/JSON integration contracts.
- Allow independent testing of planning rules.
- Avoid embedding Prolog runtime management in application services.
- Maintain clear ownership of persistent restaurant information.
- Ensure consistent and reproducible planning scenarios.
- Support secure service-to-service communication.

## 3. Considered Alternatives

### Alternative A — Execute SWI-Prolog Through Node.js Child Processes

The Backend API starts a Prolog process whenever planning functionality is required.

**Advantages:**
- Does not require a separately deployed HTTP service.
- Avoids network communication between services.
- May be sufficient for simple planning operations.

**Disadvantages:**
- The backend must manage process creation, termination, concurrency, and failures.
- Input and output serialization require explicit handling.
- Couples planning execution to the backend runtime environment.
- Does not naturally provide the independent REST service required by AI05.

### Alternative B — Independent SWI-Prolog HTTP Service with Push-Based Data Transfer

Deploy SWI-Prolog as an independent HTTP service. The Backend API retrieves the required business data and sends a complete planning snapshot in the HTTP request body.

**Advantages:**
- Clear separation between backend workflows and planning execution.
- Simplifies the Prolog service by avoiding outbound backend requests.
- Complete input snapshots facilitate consistency, reproducibility, and independent testing.
- Reduces communication dependencies during calculation execution.

**Disadvantages:**
- The Backend API must assemble and maintain the complete planning input.
- Changes to required planning data may affect backend orchestration.
- Request payloads may become large.
- Does not directly demonstrate the AI module retrieving business data from backend endpoints as described in AI06.

### Alternative C — Independent SWI-Prolog HTTP Service with Pull-Based Data Retrieval

Deploy SWI-Prolog as an independent HTTP service. The Backend API initiates calculations using scenario identifiers and execution parameters, while Prolog retrieves the required business data from documented Backend API endpoints.

**Advantages:**
- Directly aligns with the data-retrieval responsibilities described in AI06.
- Preserves independent planning execution and backend data ownership.
- Allows the Prolog service to construct and refresh its knowledge base from backend information.
- Keeps data retrieval separate from the planning rules.
- Supports independent testing using controlled planning inputs.

**Disadvantages:**
- Requires outbound HTTP communication and service authentication from Prolog.
- Introduces additional network requests and failure scenarios.
- Requires mechanisms to ensure consistency across retrieved data.
- Increases integration and configuration complexity.

## 4. Decision

The team adopts **Alternative C — Independent SWI-Prolog HTTP Service with Pull-Based Data Retrieval**.

The Node.js/Express Backend API remains the entry point for requests originating from the Web Application.

Application services coordinate workflows requiring planning results through the following Clean Architecture integration:

- The **Application layer** defines an AI Planning Port.
- The **Infrastructure layer** implements the port through an HTTP adapter.
- The adapter communicates with the SWI-Prolog service using HTTP/JSON.
- The **Domain layer** remains independent of SWI-Prolog and HTTP-specific mechanisms.

### Planning Request Flow

1. An authorized user initiates a planning calculation through the SPA.
2. The Backend API validates the request and invokes the AI Planning Port.
3. The Infrastructure adapter sends the relevant scenario identifiers and execution parameters to the Prolog service.
4. Prolog retrieves the required business data from authorized Backend API endpoints.
5. The retrieved data is validated and normalized into a consistent planning input set.
6. The Prolog knowledge base is constructed or refreshed, and the planning rules execute.
7. The planning results are returned to the Backend API through HTTP/JSON.

### Business Data and Knowledge Base

The Prolog service retrieves the information required for each calculation, including:

- Pizza BOM definitions and size-dependent component consumption.
- Products, aggregates, and production-or-purchase classifications.
- Orders or daily consumption forecasts.
- Stock snapshots and stock-consumption information.
- Confirmed supplier scenarios and offers.

The knowledge base must use consistent business identifiers, relationships, and abstract stock units.

Data must be refreshed for each calculation or according to a documented refresh policy. Each calculation must use a consistent input set, recording its scenario, origin, and version or retrieval time. Missing, invalid, or incompatible data must produce explicit errors.

The Prolog service consists of:

- **HTTP Interface** translates incoming requests, outcomes and errors.
- **Planning Application** coordinates the BOM and requirements-planning use cases. Each receives a snapshot reader predicate from the service wiring.
- **Backend Data Adapter** implements that predicate by reading the authorized AI06 datasets, verifying a common snapshot and normalizing the input.
- **Planning Knowledge Base** represents normalized business facts (`src/knowledge/knowledge_base.pl`). The use case passes these facts to the rules for the lifetime of the request.
- **Planning Rules** perform BOM expansion, requirements planning, and supplier selection.

Data retrieval remains separate from the planning rules, allowing the calculation logic to operate on normalized inputs without depending directly on HTTP communication.

### Security and Data Ownership

AI06 data access requires a dedicated service token with permissions limited to the planning information required. The backend enforces Manager access on calculation endpoints exposed to the SPA. In Compose, the Prolog AI05 endpoints are reachable on the internal service network and the Prolog handlers rely on this deployment boundary.

Credentials must be securely configured and never exposed to the SPA or embedded in source code.

The Backend API remains the authoritative owner of persistent restaurant information. Prolog must not access MongoDB directly or maintain a separate authoritative data copy.

Only information necessary for planning may be retrieved, excluding customer names, contacts, and dietary profiles.

Planning calculations must not modify stored stock or create operational purchase orders. Any operational change requires separate explicit confirmation and backend validation.

## 5. Rationale

LaPrizza combines a conventional business information system with planning functionality implemented using a different programming paradigm and runtime.

The Backend API manages restaurant operations, enforces business rules, and owns persistent data, while SWI-Prolog performs planning calculations.

An independent HTTP service establishes a clear boundary between these responsibilities and avoids coupling Node.js application services to Prolog-specific execution mechanisms.

Executing Prolog through child processes would require the backend to manage runtime execution, concurrency, serialization, and failures. Although simpler in deployment, this would increase coupling and would not naturally provide the independent REST interface required by AI05.

Both Push and Pull allow Prolog to operate as an independent HTTP service. Push simplifies integration by sending complete planning snapshots, but places responsibility for assembling the calculation inputs on the Backend API.

Pull is selected because **AI06 explicitly requires the AI module to obtain business information from backend endpoints and construct or refresh its knowledge base using that information**.

This approach preserves the Backend API as the authoritative data source while assigning data retrieval and knowledge-base preparation to the Prolog service.

To prevent inconsistent calculations, retrieved information must form a coherent input set, with identifiable scenarios and versions or retrieval times. The planning rules remain independent of the retrieval mechanism, supporting reproducible tests and preserving existing calculation logic.

The decision also supports Clean Architecture by keeping the AI Planning Port in Application and its HTTP adapter in Infrastructure, allowing application services to depend on an abstraction rather than Prolog-specific code.

The team therefore prioritizes **requirements compliance, separation of responsibilities, interoperability, and testability**, accepting the additional complexity of authenticated service communication, network failures, and data consistency management.

## 6. Consequences

### Positive

- Planning logic remains separated from ordinary backend workflows.
- Prolog-specific execution details remain isolated.
- HTTP/JSON provides explicit integration contracts.
- AI05 and AI06 requirements are directly addressed.
- Planning rules and application services can be tested independently.
- The Backend API retains ownership of authoritative persistent data.
- The knowledge base is constructed from documented backend information.
- Existing planning algorithms can be preserved behind the data-retrieval layer.

### Negative and Risks

- An additional service must be deployed and configured.
- Prolog requires authenticated access to Backend API endpoints.
- Additional HTTP requests introduce network latency and failure scenarios.
- Data retrieved through multiple requests may become inconsistent without version or snapshot controls.
- Timeouts, unavailable services, and invalid responses must be handled.
- Integration contracts and operational monitoring require maintenance.
- Existing Push-based interfaces may require adaptation.

## 7. Architectural Impact

The **C4 Container Diagram** identifies the AI Planning Service as a separate SWI-Prolog container.

The Backend API communicates with the AI Planning Service through HTTP/JSON to initiate calculations.

The AI Planning Service retrieves business data through documented Backend API endpoints.

The [AI Planning Service View](../views/ai-planning-service-view.md) details the handlers, use cases and adapters. The [High-Level Module Decomposition](../views/05-module-decomposition.md) identifies these responsibilities within the SWI-Prolog container.

The **High-Level Module Uses View** represents:

- Application defining the AI Planning Port.
- Infrastructure implementing the port.
- Infrastructure communicating with the Prolog HTTP Interface.
- The Prolog use cases using the snapshot-reader predicate contract.
- The Prolog data adapter implementing the predicate over the Backend API endpoints.
- The use cases building the knowledge base and passing its facts to planning rules.

The Domain layer does not depend directly on Prolog.

MongoDB remains the authoritative persistence mechanism managed by the Backend API, without direct access from the Prolog service.

## 8. Validation

The implementation should demonstrate that:

- The Backend API initiates planning requests through the AI Planning Port.
- The Infrastructure adapter communicates with SWI-Prolog using HTTP/JSON.
- The Prolog service retrieves BOM, forecast, stock, product, and supplier information from documented Backend API endpoints.
- AI06 reads require the service token and the backend enforces Manager access to public calculation endpoints.
- Retrieved data is validated and used to construct or refresh a consistent knowledge base.
- Planning rules execute independently of HTTP communication.
- Planning results follow documented JSON response contracts.
- Application services and planning rules can be tested using mocks or controlled fixtures.
- Missing or inconsistent data, timeouts, invalid responses, and unavailable services are handled.
- Prolog does not directly access MongoDB or modify persistent stock and purchase orders.
- Operational changes require explicit confirmation and backend validation.
- The complete integration is demonstrable using the scenarios required by AI01, AI02, AI05, AI06, and WEB07.
