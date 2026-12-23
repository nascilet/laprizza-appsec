# ADR-0004: REST and JSON for API Communication

**Status:** Accepted  
**Decision Scope:** API Communication and Integration  

## 1. Context and Problem

The LaPrizza information system includes a Web Application and a Backend API that must communicate through a clearly defined interface.

The Web Application needs to access operations involving users, customers, products, allergens, pizza configuration, and other restaurant activities.

The backend must expose these capabilities without requiring the frontend to understand its internal application services, domain entities, or database implementation.

The AI Planning Service introduces a separate communication boundary between the Node.js backend and SWI-Prolog.

The team must select a communication approach that is interoperable, understandable, testable, and appropriate for the application's requirements.

## 2. Decision Drivers

- Support communication between the SPA and Backend API.
- Provide clear and consistent request and response contracts.
- Support common resource-management operations.
- Remain independent of frontend and backend implementation technologies.
- Integrate with authentication, authorization, and validation mechanisms.
- Facilitate automated API testing.
- Avoid unnecessary communication infrastructure.
- Support integration with external services.

## 3. Considered Alternatives

### Alternative A — GraphQL

Expose application data and operations through a GraphQL schema.

**Advantages:**
- Clients can request specific data fields.
- Reduces some forms of over-fetching.
- Supports strongly defined query and mutation contracts.
- Can be useful when clients require different combinations of related data.

**Disadvantages:**
- Requires additional schema and query infrastructure.
- Query complexity and authorization require careful management.
- Introduces flexibility that may not be necessary for the current application workflows.
- Can increase implementation and testing complexity.

### Alternative B — Remote Procedure Calls (RPC), such as gRPC

Expose backend operations through explicit remote procedure contracts.

**Advantages:**
- Strong operation contracts.
- Efficient serialization and communication options.
- Suitable for certain service-to-service interactions.

**Disadvantages:**
- May require additional tooling and protocol support.
- Browser integration can be more complex.
- Less directly aligned with conventional resource-oriented web operations.
- Introduces additional integration complexity for the current project.

### Alternative C — REST-Style HTTP APIs with JSON

Expose resources and application operations through HTTP endpoints, using JSON for request and response payloads.

**Advantages:**
- Native compatibility with browser-based applications.
- Straightforward integration with Express.
- Widely understood HTTP methods and status codes.
- Easy to inspect, document, and test.
- Supports separation between frontend and backend implementations.

**Disadvantages:**
- Some workflows may require multiple HTTP requests.
- Endpoint and payload conventions must be maintained.
- API evolution requires compatibility management.
- Complex data requirements may lead to over-fetching or additional endpoints.

## 4. Decision

The team adopts **REST-style HTTP communication using JSON** between the LaPrizza Web Application and Backend API.

The Backend API exposes operations through HTTP endpoints.

The API uses:

- HTTP methods according to operation semantics.
- JSON request and response bodies where appropriate.
- Meaningful HTTP status codes.
- Consistent error responses.
- Request validation at the API boundary.
- Backend-enforced authentication and authorization.

The SPA communicates with the Backend API through a dedicated API Client abstraction.

The independent SWI-Prolog Planning Service also exchanges JSON with the backend. AI05 defines JSON calculation requests and responses. AI06 publishes the backend planning datasets as JSON and the Prolog adapter translates them into the planning vocabulary. See [ADR-0013](0013-ai-planning-service.md) and the [AI Planning Service View](../views/ai-planning-service-view.md).

If another representation materially simplifies an internal dataset consumer, that resource can publish it alongside JSON. The client would select a supported response representation with `Accept` and read its `Content-Type`. JSON currently serves both clients and the deployed planning integration.

## 5. Rationale

The main reason for choosing REST and JSON is that **LaPrizza primarily requires predictable communication between a browser-based application and a backend exposing identifiable restaurant resources and operations**.

The system includes functionality such as creating, retrieving, updating, and managing customers, products, allergens, pizza sizes, and related information.

These operations map naturally to HTTP endpoints and common HTTP methods.

REST-style communication therefore provides a suitable interface without requiring a more specialized communication framework.

GraphQL could offer advantages if the frontend needed to retrieve highly variable combinations of related data or if different clients had substantially different data requirements.

However, the current architecture does not establish a requirement for that level of query flexibility. Introducing GraphQL would add schema management, query processing, and authorization complexity without a demonstrated benefit sufficient to justify that cost.

RPC technologies such as gRPC could also provide strongly defined service contracts and efficient communication. Nevertheless, the primary consumer of the Backend API is a browser-based SPA, for which conventional HTTP/JSON communication is simpler to integrate and test.

The team therefore prioritizes **interoperability, simplicity, and explicit API contracts over more specialized communication capabilities**.

JSON is selected because it is directly supported by JavaScript-based frontend and backend technologies and provides a straightforward representation for the structured data exchanged by the system.

The choice also supports the intended separation of responsibilities. The frontend communicates through published API contracts rather than directly accessing backend services or persistence.

For the AI Planning Service, HTTP/JSON provides a language-independent integration boundary between Node.js and SWI-Prolog.

However, the team distinguishes this service integration from the public REST API: planning requests may be operation-oriented, and the internal contract will be designed according to the planning requirements.

The team accepts the need to maintain endpoint conventions, API contracts, and network error handling in exchange for a familiar and relatively simple communication model.

## 6. Consequences

### Positive

- Clear communication boundary between SPA and Backend API.
- Straightforward integration with Express and browser HTTP clients.
- Familiar HTTP semantics and status codes.
- Language-independent JSON contracts.
- API endpoints can be tested without the frontend.
- Supports separation between presentation and business logic.
- HTTP/JSON supports the Prolog integration.

### Negative and Risks

- Complex frontend workflows may require multiple requests.
- API contracts must evolve carefully to avoid breaking clients.
- Network failures and latency require explicit handling.
- Poorly designed endpoints may expose implementation details.
- Authorization must be enforced for every protected operation.
- Consistent response and error conventions require discipline.

## 7. Architectural Impact

This decision is represented in:

- **C4 Container Diagram:** Web Application communicates with Backend API through REST/JSON over HTTP(S).
- **Frontend Component Diagram:** API Client encapsulates backend communication.
- **Backend Component Diagram:** REST Controllers expose application operations.
- **High-Level Module Uses:** Frontend data-access responsibilities depend on the backend Presentation interface.

The SWI-Prolog integration uses an HTTP/JSON adapter in Infrastructure for AI05 and a data adapter inside the planning service for AI06.

The public REST API and the internal planning-service contract remain separate interfaces.

## 8. Validation

The implementation should demonstrate that:

- HTTP endpoints follow consistent naming and method conventions.
- Request and response payloads have documented structures.
- Controllers use meaningful HTTP status codes.
- Validation failures produce appropriate client responses.
- Authentication and authorization are enforced by the backend.
- Frontend components use an API Client rather than implementing HTTP requests throughout the View.
- API integration tests cover successful and unsuccessful requests.
- Internal domain objects and database-specific representations are not unnecessarily exposed.
- The AI Planning Service uses a clearly defined HTTP/JSON contract.
