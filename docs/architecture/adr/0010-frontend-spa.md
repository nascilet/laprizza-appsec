# ADR-0010: Single-Page Application Architecture

**Status:** Accepted 
**Decision Scope:** Web Application Architecture  

## 1. Context and Problem

LaPrizza requires a web application supporting restaurant management operations and interactive user experiences.

The system includes conventional workflows for managing restaurant information, as well as 3D functionality for pizza customization and kitchen visualization.

These interactive features require frequent updates to the user interface, coordination of application state, and communication with the Backend API.

The team must choose a frontend architecture that supports both conventional management interfaces and interactive 3D experiences while preserving a clear separation from backend business logic.

## 2. Decision Drivers

- Support interactive user interfaces and 3D visualization.
- Avoid unnecessary full-page reloads during user workflows.
- Maintain application state across related interactions.
- Separate frontend presentation from backend business responsibilities.
- Consume the Backend API through a defined communication interface.
- Support modular development and future evolution.
- Avoid unnecessary deployment and integration complexity.

## 3. Considered Alternatives

### Alternative A — Traditional Multi-Page Application (MPA)

The server generates or delivers a new HTML page for each major navigation action.

**Advantages:**
- Straightforward navigation and server-side rendering.
- Less client-side state management for simple pages.
- Suitable for content-oriented applications.

**Disadvantages:**
- Full-page navigation can interrupt interactive experiences.
- Preserving 3D visualization state across navigation requires additional mechanisms.
- May introduce tighter coupling between page rendering and server-side application behavior.

### Alternative B — Separate Web Applications for Management and 3D Features

Implement conventional restaurant management and 3D functionality as separate frontend applications.

**Advantages:**
- Strong separation between application areas.
- Independent frontend development and deployment.
- Different technologies could be used for different experiences.

**Disadvantages:**
- Additional deployment and integration complexity.
- Potential duplication of authentication, navigation, and API communication.
- More complex transitions between management interfaces and 3D experiences.
- Additional coordination of shared application state.

### Alternative C — Single-Page Application (SPA)

Implement one browser-based application responsible for client-side navigation, presentation, and interaction, communicating with the backend through APIs.

**Advantages:**
- Supports interactive, stateful interfaces.
- Facilitates integration of 3D experiences.
- Avoids full-page reloads during ordinary client-side navigation.
- Allows reusable frontend components.
- Provides a clear separation between frontend and backend containers.

**Disadvantages:**
- Requires client-side routing and state management.
- Increases frontend implementation complexity.
- Requires explicit handling of loading states, authentication, and API failures.
- Initial application loading and bundle size require attention.

## 4. Decision

The team adopts a **Single-Page Application (SPA)** architecture for the LaPrizza Web Application.

The SPA is responsible for:

- Rendering the user interface.
- Handling client-side navigation.
- Managing presentation state and user interactions.
- Integrating the 3D pizza customization and kitchen visualization features.
- Communicating with the Backend API through REST/JSON.

The Backend API remains responsible for authoritative business operations, validation, authorization, and persistence.

The internal frontend structure follows the MVVM pattern defined in another ADR.

The choice of SPA does not determine the specific frontend framework.

## 5. Rationale

The main reason for choosing a SPA is that **LaPrizza combines conventional restaurant management workflows with interactive 3D experiences that benefit from persistent client-side state and incremental interface updates**.

In the pizza customization scenario, users interact with a visual representation while changing configuration options. These interactions should update the interface without requiring a complete page reload.

Similarly, kitchen visualization involves presenting and updating information within an interactive graphical environment.

A traditional MPA would be technically capable of supporting these features, but it would require additional mechanisms to preserve interactive state across page transitions. This would add complexity to experiences that are naturally managed within a client-side application.

A separate frontend application for 3D functionality would provide stronger deployment isolation. However, it would also introduce additional integration work and potentially duplicate navigation, authentication, and communication with the Backend API.

The team does not currently identify a requirement for independent deployment of the 3D features that would justify this additional complexity.

A single SPA therefore provides a more appropriate balance between **interactive capabilities, shared application infrastructure, and deployment simplicity**.

This decision is also consistent with the REST/JSON communication approach established in ADR-0004. The frontend can evolve independently of the backend's internal implementation while consuming its published API.

The team accepts the additional responsibility of managing client-side routing, state synchronization, loading behavior, and frontend performance.

## 6. Consequences

### Positive

- Interactive views can update without full-page reloads.
- 3D features can share navigation, authentication, and API communication.
- Frontend and backend remain separate deployable components.
- Reusable frontend components support maintainability.
- The architecture supports the MVVM pattern.

### Negative and Risks

- Client-side routing and state management require careful design.
- Large frontend bundles may affect initial loading performance.
- Network failures must be handled explicitly.
- Authentication and authorization cannot rely on client-side controls.
- Poor state management may cause inconsistencies between views.

## 7. Architectural Impact

The **C4 Container Diagram** represents the Web Application as a single SPA container.

The **Frontend Component Diagram** identifies UI, navigation, ViewModels, Models, API communication, and 3D components within the same application.

The **High-Level Module Decomposition** organizes the frontend according to MVVM.

The 3D functionality is integrated into the SPA rather than deployed as a separate frontend application.

## 8. Validation

The implementation should demonstrate that:

- Client-side navigation works without unnecessary full-page reloads.
- Interactive pizza customization can update the displayed configuration.
- Kitchen visualization can update according to application state.
- Frontend components communicate with the backend through an API abstraction.
- Business rules remain authoritative in the Backend API.
- The 3D features do not require a separately deployed frontend application.
