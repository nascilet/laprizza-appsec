# ADR-0012: Three.js Integrated into the Single-Page Application

**Status:** Accepted
**Decision Scope:** 3D Visualization Architecture  

## 1. Context and Problem

LaPrizza includes interactive 3D functionality associated with pizza customization and kitchen visualization.

The project defines scenarios involving the visual configuration of pizzas and the representation of kitchen and food preparation activities.

These experiences must operate alongside the main Web Application and, where appropriate, use information obtained through the Backend API.

The team must determine how to integrate the 3D functionality without introducing unnecessary coupling, duplicated application infrastructure, or excessive deployment complexity.

The project context identifies Three.js as the browser-based 3D technology used for these experiences.

## 2. Decision Drivers

- Support the required 3D visualization and interaction scenarios.
- Integrate 3D experiences with existing application workflows.
- Reuse frontend navigation, authentication, and API communication.
- Separate rendering concerns from application state.
- Support reusable scene and interaction functionality.
- Avoid unnecessary deployment complexity.
- Maintain compatibility with the SPA and feature-oriented organization in ADR-0011.

## 3. Considered Alternatives

### Alternative A — Separate 3D Web Application

Develop and deploy 3D functionality as an independent frontend application.

**Advantages:**
- Independent deployment and release cycles.
- Stronger isolation of 3D dependencies.
- Greater freedom to choose a separate frontend architecture.

**Disadvantages:**
- Additional deployment and integration complexity.
- Potential duplication of authentication, navigation, and API communication.
- More complex coordination of application state.
- Less seamless transitions between ordinary workflows and 3D experiences.

### Alternative B — Custom WebGL Rendering Inside the SPA

Implement the 3D functionality using lower-level browser graphics APIs.

**Advantages:**
- Direct control over graphics implementation.
- Fewer dependencies on high-level 3D libraries.
- Flexibility for specialized rendering requirements.

**Disadvantages:**
- Greater implementation effort for scenes, cameras, materials, and interaction.
- More graphics-specific code to maintain.
- Additional development risk without a demonstrated requirement for low-level control.

### Alternative C — Three.js Integrated into the SPA

Use Three.js for 3D rendering and interaction within the existing Web Application.

**Advantages:**
- Provides established abstractions for browser-based 3D graphics.
- Integrates with existing SPA workflows.
- Allows shared navigation, authentication, and API communication.
- Supports modular organization of scenes, rendering, and interaction.
- Avoids introducing another deployable frontend application.

**Disadvantages:**
- Adds graphics-related dependencies to the SPA.
- Requires lifecycle and resource management.
- Complex scenes may affect browser performance.
- Requires synchronization between application state and rendered objects.

## 4. Decision

The team adopts **Three.js as the 3D visualization technology integrated into the LaPrizza SPA**.

Three.js supports the current kitchen visualization feature and is the selected technology for planned pizza customization.

The 3D functionality is organized within the SPA feature that uses it, following [ADR-0011](0011-frontend-component-architecture.md).

Its responsibilities include:

- Scene and asset management.
- Rendering and camera management.
- User interaction and visual controls.

For the kitchen viewer, an application use case obtains the active layout through a layout-source port and starts the scene through a rendering port. The Angular page owns navigation, local feedback and browser lifecycle. Three.js implements the rendering port. The layout calculation operates on configuration data and dimensions independently of WebGL.

Application data and backend communication remain outside the Three.js rendering implementation.

The 3D functionality is not deployed as a separate frontend container.

## 5. Rationale

The main reason for integrating Three.js into the SPA is that **the 3D features are part of LaPrizza's user workflows rather than independent applications**.

Pizza customization requires coordination between user-selected configuration options, application state, and the visual representation of the pizza.

Separating the 3D experience into another application would require additional mechanisms for transferring configuration state, coordinating authentication, and maintaining consistent navigation.

Although independent deployment could provide stronger isolation, the current requirements do not demonstrate a need for the 3D functionality to operate as a separately deployed product.

Integration into the SPA therefore reduces unnecessary system-level complexity and supports a more coherent user experience.

Three.js is preferred over implementing graphics functionality directly with WebGL because it provides established abstractions for scene management, cameras, rendering, and object interaction.

Using lower-level WebGL would offer more direct control, but it would also require the team to implement and maintain functionality that Three.js already provides.

The project does not establish specialized rendering requirements that would justify this additional development effort.

The feature may coordinate presentation state in the Angular component or extract a ViewModel when it benefits the feature. The scene receives its data through the rendering port, which keeps graphics-specific code outside the application workflow.

The team therefore prioritizes **integration with existing workflows, reduced graphics implementation effort, and separation between rendering and application behavior**.

The accepted trade-offs include additional frontend dependencies, browser performance considerations, and the need to manage graphics resources correctly.

## 6. Consequences

### Positive

- 3D functionality is available within the main Web Application.
- Navigation, authentication, and API communication can be shared.
- Three.js reduces the need for low-level graphics implementation.
- Rendering responsibilities can remain modular.
- The scene can be substituted when testing the application workflow and presentation state.
- No additional frontend deployment is required.

### Negative and Risks

- Three.js increases frontend dependency and bundle complexity.
- Rendering may consume significant CPU, GPU, and memory resources.
- Scenes and assets require lifecycle management.
- Presentation state and scene lifecycle must remain synchronized, including when loading assets asynchronously.
- Visual testing may require techniques beyond ordinary unit testing.
- Poor rendering performance may affect the overall SPA experience.

## 7. Architectural Impact

The **C4 Container Diagram** represents a single Web Application container containing the 3D functionality.

The **High-Level Module Decomposition** places kitchen visualization inside the Web Application feature modules, with responsibilities for:

- Scene and Asset Management
- Rendering and Camera
- Interaction and Controls

The [Kitchen Visualization Component View](../views/kitchen-visualization-view.md) details the viewer, application use case, spatial rules, HTTP adapter and graphics adapter. The renderer receives the active layout through the application workflow and resolves the resources referenced by that layout.

## 8. Validation

The implementation should demonstrate that:

- Three.js scenes operate inside the SPA.
- Switching the active configuration changes the kitchen shown when the viewer is opened again.
- Rendering components remain separate from backend business logic.
- The use case can be tested with a substitute data source and renderer.
- Scene resources are disposed of appropriately.
- The 3D features do not require an independent frontend deployment.

## Addendum (Sprint 3): the Viewer as a Time Projection of the Preparation Plan

**Status:** Accepted
**User stories:** VIS08 (implemented); VIS09–VIS12, WEB10, WEB11 and BCK17 are expected to reuse it.

### Context

VIS08 animates the assembly line from the AI preparation plan. Its requirements constrain how the scene handles time:

- "Keep dispenser, conveyor, articulated-arm and oven animation smooth and synchronized using a shared simulation clock".
- "Changing speed must preserve the current simulated instant and activity progress".
- "Never activate standalone defaults silently because a plan is missing or invalid".
- "Missing or invalid plan data must produce a clear unavailable or blocked state, never an invented sequence or default baking duration".

### Decision

1. **One clock.** Each viewer session has one `SimulationClock` (`t = t0 + (wall − w0) × speed`). Every speed change, pause or seek re-anchors it at the current instant.
2. **The state is a function of the plan and the instant.** The visual state is the pure function `playbackAt(schedule, t)` of the validated plan. The scene, the timeline and the notices all draw from the same frame. There are no timers or tweens per pizza.
3. **Fail closed.** The plan is validated against contract v1, the open queue, the operational resources of its kitchen revision and the scene capabilities. A missing plan gives the *unavailable* state; an invalid, stale or undrawable plan gives the *blocked* state, with its issues.
4. **Explicit modes.**
   - The local simulation (`STANDALONE`, FIFO with 5 s baking) runs only when the user chooses it and is always labelled.
   - Plan playback has no side effects.
   - An operational mode that reports execution transitions is left to BCK17 and WEB10, which must make it explicit and authorized.
5. **Lifecycle.** The time core lives in `features/kitchen/domain` and `application`, without Angular or Three.js. The scene reads it on its render loop and releases the animation resources on dispose.

### Alternatives Rejected

- **Timers or tweens per pizza.** They drift, must all be rewritten on every speed change, and give no guarantee that the 3D scene and the timeline agree.
- **The viewer computing missing durations or a FIFO order.** This would present a sequence the AI did not plan (VIS08, WEB11).

### Consequences

- Playback logic is tested without a renderer.
- Other viewer user stories share one time model instead of adding their own.
- An invalid plan cannot be played until it is corrected or another plan is chosen.
