# ADR-0011: Component-Based Frontend Architecture with Separation of Concerns

**Status:** Accepted 
**Decision Scope:** Frontend Internal Architecture

## 1. Context and Problem

The LaPrizza SPA must support conventional user interfaces and interactive 3D experiences.

These features involve rendering, user interactions, presentation state, application operations, and communication with the Backend API.

Without clear architectural boundaries, UI components may accumulate unrelated responsibilities, making them difficult to maintain and test.

This is particularly relevant for Three.js features, where rendering logic must remain independent of application state and backend communication.

The team must define an architecture that supports these responsibilities without introducing unnecessary abstractions.

## 2. Decision Drivers

- Separate visual rendering from application behavior.
- Support reactive and state-driven interfaces.
- Keep API communication outside visual components.
- Allow complex presentation logic to be tested independently of rendering.
- Support conventional and 3D interfaces.
- Promote modularity and maintainability.
- Avoid unnecessary architectural layers.
- Remain compatible with the SPA architecture.

## 3. Considered Alternatives

### Alternative A — Model-View-ViewModel (MVVM)

Organize the frontend into View, ViewModel, and Model responsibilities.

**Advantages:**
- Explicit separation of presentation, state, and data.
- Supports testable presentation behavior.
- Suitable for complex state-driven interfaces.

**Disadvantages:**
- Introduces additional architectural boundaries.
- May require unnecessary abstractions for simple features.
- Requires careful coordination between ViewModels and Models.

### Alternative B — Model-View-Controller (MVC)

Use controllers to coordinate user interactions between views and models.

**Advantages:**
- Established separation of concerns.
- Clear distinction between presentation, data, and interaction coordination.

**Disadvantages:**
- Introduces controller responsibilities alongside component-based UI mechanisms.
- May increase coordination complexity for reactive interfaces.

### Alternative C — Component-Based Architecture with Separation of Concerns

Organize the frontend by functional features, using UI components for presentation and dedicated services when state management, application coordination, or data access requires separation.

**Advantages:**
- Aligns with component-based frontend development.
- Supports reusable and independently maintainable features.
- Separates rendering, state, and API communication.
- Allows complex behavior to be extracted into dedicated services.
- Avoids mandatory architectural layers for simple features.

**Disadvantages:**
- Requires clear conventions for component and service responsibilities.
- Components may become oversized if responsibilities are not controlled.
- Shared state requires careful management.

## 4. Decision

The team adopts a **Component-Based Architecture with Separation of Concerns**, organized by functional features.

The architecture establishes the following responsibilities:

### UI Components

Responsible for rendering information, handling user interactions, and managing simple local presentation state.

Includes conventional interfaces, navigation, forms, and Three.js visualization components.

### Presentation and State Management

Responsible for coordinating complex presentation behavior and managing state shared between components.

Dedicated state or presentation services are introduced when justified by feature complexity or reuse.

### Data Access

Responsible for communication with the Backend REST API and client-side data representations.

API communication is encapsulated in dedicated services and remains independent of visual rendering.

Authoritative business rules and authorization remain enforced by the Backend API.

These responsibilities do not require separate architectural layers for every feature.

## 5. Rationale

The main reason for this decision is that **LaPrizza requires clear separation between visual rendering, application state, and backend communication without imposing unnecessary abstractions across all frontend features**.

The pizza customization feature illustrates this requirement.

Conventional UI controls and a Three.js scene may depend on the same pizza configuration state. This state must remain independent of the rendering implementation so that both interfaces can react consistently to changes.

A dedicated state service can coordinate this behavior without coupling application logic to cameras, meshes, or rendering loops.

MVVM could provide the same separation. However, requiring explicit ViewModel responsibilities throughout the application may introduce complexity in simpler management interfaces.

The selected approach preserves testability and independence from rendering technology while allowing each feature to use only the abstractions it requires.

The team therefore prioritizes **modularity, separation of concerns, and proportional implementation complexity**.

## 6. Consequences

### Positive

- Clear separation between rendering, state management, and API communication.
- Simple features do not require unnecessary architectural layers.
- Complex presentation behavior can be isolated and tested independently.
- Conventional and 3D interfaces can share application state.
- Features can be developed and maintained independently.
- Rendering implementations can evolve without affecting data access.

### Negative and Risks

- Component and service responsibilities require consistent conventions.
- Components may accumulate excessive logic if responsibilities are not extracted appropriately.
- Shared state may introduce synchronization complexity.
- Different features may become inconsistent without architectural guidelines.

## 7. Architectural Impact

The **High-Level Module Decomposition** should identify frontend features and shared responsibilities, including UI components, presentation state, and data access.

The **High-Level Module Uses View** should represent the dependencies between these responsibilities.

The **Frontend Component Diagram** should distinguish conventional UI components, Three.js visualization, state management, and API communication services.

Three.js remains responsible for visual rendering, while application state and backend communication remain independent of the rendering implementation.

The concrete frontend framework will be selected separately in another ADR-

## 8. Validation

The implementation should demonstrate that:

- UI components do not directly implement backend workflows.
- Three.js components do not directly access the Backend API.
- API communication is encapsulated in dedicated services.
- Complex or shared presentation state is separated from rendering.
- Presentation behavior can be tested without starting a Three.js scene.
- Simple features do not introduce unnecessary architectural layers.
- Frontend features follow consistent component and service responsibilities.