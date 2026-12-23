# Kitchen Visualization — Component View

## 1. Purpose

This view refines Kitchen Visualization within the Web Application. It describes how a Manager or Staff member opens the active kitchen layout, explores the interactive scene, plays the AI preparation plan on the assembly line (VIS08), follows the pending pizzas of the preparation queue (WEB10), and receives feedback when loading fails or the plan cannot be played. When a preparation plan is Active, the viewer shows the kitchen revision that plan was calculated with and blocks plans calculated for another revision (WEB10, BCK14). The Backend API owns the configuration and its revisions, the preparation plans, the preparation queue and their persistence. [Container View](03-container.md) · [Kitchen Configuration Domain Model](../../domain/kitchen-configuration.md)

## 2. Primary Presentation

The C4 component diagram shows the parts of the Angular SPA that open the viewer, retrieve the active layout and the Active plans, play the plan on a shared simulation clock, follow the pending pizzas, and render the kitchen scene.

![Kitchen Visualization components](../diagrams/svg/kitchen_visualization_component.svg)

**PlantUML source** [kitchen_visualization_component.puml](../diagrams/puml/kitchen_visualization_component.puml)

## 3. Element Catalog

### 3.1 Components and Responsibilities

| Component | Technology / Type | Responsibility |
|---|---|---|
| **Kitchen Visualization** | Angular / TypeScript | `KitchenViewer` owns the page lifecycle, feedback and retry, the playback mode (AI plan or labelled local simulation), plan selection, the transport bar and the plan timeline. `OpenKitchenVisualization` requests the active layout and the Active plans, blocks plans calculated for another kitchen revision with `incompatiblePlans()`, loads the plan's revision and opens a scene when a layout is available. |
| **Kitchen Layout Retrieval** | TypeScript / HTTP | `KitchenConfigService` implements `KitchenLayoutSource`. It calls the Backend API for the active configuration or a given revision, returns `code`, `revision` and `content` as the layout, and maps 404 to null. |
| **Active Plan Retrieval** | TypeScript / HTTP | `ActivePlanService` implements `ActivePlanSource`. It reads the Active preparation plans and keeps the identifier and kitchen revision of each one. |
| **Plan and Queue Retrieval** | TypeScript / HTTP | `KitchenPlanService` implements `KitchenPlanSource`. It reads the Active or selected preparation plan, the open pizzas of the preparation queue and the operational resources of the kitchen revision the plan was calculated for. |
| **Plan Playback** | TypeScript | `LoadKitchenSchedule` loads the plan and `validatePlan` checks it against contract v1, the queue, the resources and the scene, returning a `KitchenSchedule` or the blocking issues. `KitchenPlayback` keeps one `SimulationClock`; `playbackAt(schedule, t)` gives the state of every pizza and resource at an instant. `standaloneSchedule` builds the local FIFO simulation. No Angular or Three.js dependency. |
| **Pending Pizza Feed** | TypeScript / RxJS / HTTP | `PendingPizzaFeed` reads the pending pizzas every 5 seconds through `PendingPizzaSource`, keeps one entry per work item, and reports the `live`, `stale` or `unavailable` state. `PendingPizzaService` implements the port with the preparation queue endpoint. `PendingPizzaPanel` shows the result. |
| **Kitchen Scene Rendering** | Three.js / WebGL | `KitchenScene`, its factory, spatial rules, builders and resource loaders build and render the scene. They handle camera and lighting controls and manage graphics resources. `AssemblyLineRig` and `KitchenAnimator` draw each playback frame on the line: crusts, belt, arms, ovens and slots, station markers and labels. |

### 3.2 External Elements

| External Element | Technology / Type | Interaction |
|---|---|---|
| **Manager or Staff member** | Person | Opens and explores the kitchen in the browser. |
| **Backend API** | Node.js / Express | Publishes the kitchen configuration and its revisions, the preparation plans and the preparation queue through REST / JSON. |

### 3.3 Relationships and Dependencies

The arrows represent runtime collaboration during layout retrieval and rendering.

| Source | Destination | Relationship |
|---|---|---|
| Manager or Staff member | Kitchen Visualization | Opens and explores the kitchen through the viewer. |
| Kitchen Visualization | Kitchen Layout Retrieval | Requests the active layout through `KitchenLayoutSource`. |
| Kitchen Layout Retrieval | Backend API | Reads `GET /api/kitchen-configurations/active` and `GET /api/kitchen-configurations/{code}/revisions/{revision}`. |
| Kitchen Visualization | Active Plan Retrieval | Requests the Active plans through `ActivePlanSource`. |
| Active Plan Retrieval | Backend API | Reads `GET /api/preparation-plans/active`. |
| Kitchen Visualization | Pending Pizza Feed | Starts the feed when the page opens and stops it when the page closes. |
| Pending Pizza Feed | Backend API | Reads `GET /api/preparation-queue/items?status=PENDING`. |
| Kitchen Visualization | Kitchen Scene Rendering | Passes the layout to `KitchenSceneFactory` and manages the scene through `KitchenSceneHandle`. |
| Kitchen Visualization | Plan Playback | Loads a validated plan or starts the local simulation; play, pause, restart, speed, "now". |
| Plan Playback | Plan and Queue Retrieval | Requests the plan, the open pizzas and the kitchen revision through `KitchenPlanSource`. |
| Plan and Queue Retrieval | Backend API | Reads `GET /api/preparation-plans/active`, `GET /api/preparation-plans/{id}`, `GET /api/preparation-plans`, `GET /api/preparation-queue/items?groups=open` and `GET /api/kitchen-configurations/{code}/revisions/{revision}`. |
| Kitchen Scene Rendering | Plan Playback | Reads the frame of the shared clock on every render through `PlaybackSource`. |

### 3.4 Provided and Required Interfaces

| Component | Provided Interface | Required Interface |
|---|---|---|
| **Kitchen Visualization** | Interactive viewer and opening workflow | `KitchenLayoutSource`, `ActivePlanSource`, `PendingPizzaSource`, `KitchenSceneFactory` and `KitchenSceneHandle` |
| **Kitchen Layout Retrieval** | `KitchenLayoutSource` for loading the active layout or a given revision | Active configuration and revision endpoints of the Backend API |
| **Active Plan Retrieval** | `ActivePlanSource` for loading the Active plans | Active preparation plans endpoint of the Backend API |
| **Plan and Queue Retrieval** | `KitchenPlanSource` | Preparation plan, preparation queue and kitchen revision endpoints |
| **Plan Playback** | `PlaybackSource` (schedule and frame at the current instant) and the transport operations | `KitchenPlanSource` and the scene capabilities (oven slots, stations) |
| **Pending Pizza Feed** | Feed state for the viewer | Preparation queue endpoint of the Backend API |
| **Kitchen Scene Rendering** | `KitchenSceneFactory` and `KitchenSceneHandle` for opening, resizing, updating lighting labels, attaching a playback, reporting capabilities and disposing of the scene | Three.js / WebGL, model and texture resources and `PlaybackSource` |

## 4. Architectural Decisions and Constraints

### 4.1 Separation of Responsibilities and Dependency Inversion

The opening use case coordinates loading and scene creation. The scene applies the positions supplied by the backend and computes the dimensions of procedural assembly-line geometry. The Angular page wires the HTTP layout source and Three.js scene factory into the opening use case.

Interface segregation limits the layout source to the two read operations (active layout and revision), the plan source to the Active plans, and the scene handle to the operations needed during the viewer lifecycle. Layout management has its own interface. Tests can substitute the layout reader and renderer independently.

### 4.2 Viewer Lifecycle and Feedback

- A missing active configuration shows an empty view. Managers receive the configuration action, and Staff receive guidance to wait for activation.
- An active layout with missing or invalid placements shows an update message. Managers can open the configuration page to edit it or activate a replacement.
- Connection, server and authorization errors use the shared API feedback. Transient API errors offer retry.
- Synchronous startup failure uses the renderer error state. The viewer reports `ready` after model and texture loading completes. If loading a required resource fails, the viewer disposes of the incomplete scene and offers retry in a separate resource error state.

### 4.3 Plan Playback

- One `SimulationClock` per viewer session. The visual state is a pure function of the validated schedule and the simulated instant; there are no timers per pizza. Speed changes re-anchor the clock at the current instant.
- A missing plan gives the *unavailable* state and an invalid, stale or undrawable plan the *blocked* state, with its issues. Neither starts the local simulation, which runs only when the user chooses it and is always labelled.
- The viewer is read only: it never rewrites the plan or reports execution events (operational mode is BCK16–BCK18 / WEB10).
- See [VIS08](../../user-stories/VIS/VIS08/README.md) and the addendum to [ADR-0012](../adr/0012-threejs-integration.md).

### 4.4 Active Plan, Pending Pizzas and Session Recovery (WEB10)

- Each read returns the complete list of pending pizzas and replaces the previous one, keyed by work item identifier, so a reconnection never shows a pizza twice.
- A new read only starts after the previous one finishes.
- Without a successful read the panel says the pizzas are unavailable; after 15 seconds without a successful read they are hidden and the panel shows the time of the last update.
- With no Active plan the viewer shows the active kitchen. When every Active plan was calculated with the active kitchen code and revision, the viewer loads that revision and shows it. When a plan was calculated with another code or revision, or that revision no longer exists, the scene is not created and the viewer asks for a new plan; resources are never remapped to another layout (BCK14 AC5, ADR-0027).
- Closing the page stops the feed and disposes of the scene, including the picking listeners, so returning starts a single feed and a single animation loop. [WEB10](../../user-stories/WEB/WEB10/README.md)

### 4.5 Spatial Rules and Asset Resolution

The active record's `code` matches `content.id`, and `content.version` identifies the layout document version. `revision` is incremented on each change of the configuration (BCK13). The layout reader passes `content` to the viewer, with `code` and `revision` to compare with the Active plans.

The scene reads furniture and utensil transforms from `environment.decor` and assembly-line transforms from `assemblyLine.placements` (`pizzaOven` may list several ovens; their slots come from the oven model). It resolves model and texture URLs from the active layout and uses bundled defaults for omitted optional asset references. General equipment with `model.type = gltf` loads from the published URL, keeps its authored materials, and is oriented and fitted to the configured dimensions.

### 4.6 Verification

- The spatial rules tests evaluate assembly-line dimensions without a renderer. [Assembly-line layout test](../../../frontend/src/app/features/kitchen/domain/assembly-line-layout.spec.ts)
- The layout builder tests check model loading, dimensions and transforms with a substitute loader for imported equipment. [Layout builder test](../../../frontend/src/app/features/kitchen/rendering/layout/kitchen-layout.builder.spec.ts)
- The layout retrieval tests check the HTTP contract of the active configuration and of a revision, and the classification of a missing layout or revision. [Kitchen configuration service test](../../../frontend/src/app/features/kitchen/services/kitchen-config.service.spec.ts)
- The viewer tests substitute the renderer and cover lifecycle, missing configuration, API errors, startup errors, and asynchronous asset failure with retry. [Kitchen Viewer test](../../../frontend/src/app/features/kitchen/pages/kitchen-viewer/kitchen-viewer.spec.ts)
- The plan compatibility and viewer tests check that a plan with the active revision is shown with that revision, that a plan with another revision or a missing revision is blocked without creating the scene, and that a failure reading the plans offers retry. [Plan compatibility test](../../../frontend/src/app/features/kitchen/domain/plan-compatibility.spec.ts)
- The pending pizza tests check deduplication, reconnection, the stale and unavailable states, and that no timer remains after leaving the page. [Pending pizza feed test](../../../frontend/src/app/features/kitchen/application/pending-pizza-feed.spec.ts)
- The playback tests cover the clock, plan validation, the state at an instant, the belt and arms, loading the plan and the local simulation without a renderer; the animator tests use a substitute assembly line. [VIS08 tests](../../user-stories/VIS/VIS08/README.md#6-testing)
- The demonstrations exercise opening the mounted viewer and switching the active layout. [Viewer demonstration](../../user-stories/VIS/VIS01/README.md) · [Kitchen configuration scenario](../../user-stories/WEB/WEB06/README.md)

## 5. Related Documentation

- [Container View](03-container.md)
- [Frontend Restaurant Operations Component View](frontend-restaurant-operations-view.md)
- [Kitchen Configuration Domain Model](../../domain/kitchen-configuration.md)
- [Active Configuration Sequence](../../user-stories/WEB/WEB06/diagrams/sequence-diagram-getActive.puml)
- [ADR-0011 — Frontend Component Architecture](../adr/0011-frontend-component-architecture.md)
- [ADR-0012 — Three.js Integration](../adr/0012-threejs-integration.md)
- [ADR-0027 — Versioned Planning Reference Data](../adr/0027-versioned-planning-reference-data.md)
- [ADR-0034 — Preparation Plan Lifecycle and Single Active Allocation](../adr/0034-preparation-plan-lifecycle.md)