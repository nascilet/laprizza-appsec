# ADR-0014: Frontend Framework Selection

**Status:** Accepted
**Decision Scope:** Frontend Technology Selection

## 1. Context and Problem

The LaPrizza Web Application requires a modular Single-Page Application (SPA) supporting restaurant management, authentication workflows, and interactive 3D experiences.

The frontend must provide reusable components, client-side navigation, forms, reactive state management, and communication with the Backend REST API.

The team must select a framework that supports these requirements while promoting consistent development and maintainability.

## 2. Decision Drivers

- Support a modular, component-based SPA.
- Provide routing, HTTP communication, and form handling.
- Support reactive state management.
- Facilitate authentication and session-related functionality.
- Integrate with Three.js.
- Promote maintainability and consistent development practices.
- Minimize unnecessary dependencies and architectural complexity.
- Leverage the team's existing academic exposure to the framework.

## 3. Considered Alternatives

### Alternative A — React with TypeScript

**Advantages:**
- Flexible component-based architecture.
- Large ecosystem for routing, forms, and state management.
- Supports Three.js integration.

**Disadvantages:**
- Requires complementary libraries for several application concerns.
- Architectural consistency depends on team conventions.
- Additional technology choices increase integration responsibilities.

### Alternative B — Vue.js with TypeScript

**Advantages:**
- Component-based architecture with built-in reactivity.
- Supports reusable and modular interfaces.
- Relatively accessible development model.
- Supports Three.js integration.

**Disadvantages:**
- Requires complementary solutions for some application concerns.
- Architectural consistency depends on team conventions.

### Alternative C — Angular with TypeScript

**Advantages:**
- Integrated routing, dependency injection, HTTP communication, and forms.
- Established component and service conventions.
- Supports reactive state management.
- Promotes consistent organization across features.
- Supports Three.js integration.
- Already covered in the team's coursework.

**Disadvantages:**
- Steeper learning curve.
- Greater initial framework complexity.
- Risk of introducing unnecessary abstractions.

## 4. Decision

The team adopts **Angular with TypeScript** as the frontend framework for the LaPrizza SPA.

Angular will provide the foundation for reusable UI components, client-side navigation through Angular Router, forms, reactive state management, and Backend API communication.

The implementation will favor Angular's built-in capabilities and introduce additional libraries or abstractions only when justified by application requirements.

## 5. Rationale

Angular provides an integrated set of capabilities for developing the different frontend features required by LaPrizza.

Its component and service model supports modular development and separation between presentation, application state, and data access.

Built-in routing, HTTP communication, forms, and dependency injection reduce the need to select and maintain separate libraries for fundamental application concerns. Angular Router provides native support for client-side navigation, route guards, and lazy loading, avoiding the need for an additional routing solution.

React and Vue.js are viable alternatives, but their greater flexibility requires additional decisions and conventions to maintain consistency across the application.

Angular also supports the integration of Three.js within the SPA, allowing interactive 3D features to coexist with conventional management interfaces.

The decision was also influenced by the team's exposure to Angular during coursework. This provides an opportunity to apply and consolidate acquired knowledge while reducing the initial effort required to adopt the framework within the project's timeframe.

Although Angular introduces a steeper learning curve, the team considers its integrated capabilities, consistent development model, and alignment with coursework beneficial for the project's maintainability and feasibility.

## 6. Consequences

### Positive

- Consistent framework and development conventions across frontend features.
- Integrated routing, forms, HTTP communication, and dependency injection.
- Modular components and reusable services.
- Support for reactive interfaces and Three.js integration.
- TypeScript-based static typing.
- Opportunity to apply knowledge acquired during coursework.

### Negative and Risks

- Initial learning effort and framework complexity.
- Dependency on Angular's ecosystem and release cycle.
- Additional care required for Three.js lifecycle and resource management.
- Risk of overengineering if unnecessary abstractions are introduced.

## 7. Architectural Impact

The **Frontend Component View** must represent Angular components, services, routing, state management, API communication, and Three.js integration.

The **High-Level Module Decomposition** and **Module Uses View** should reflect the frontend's component-based organization and separation of responsibilities.

The **Container View** continues to represent the SPA as a frontend container communicating with the Backend API.

## 8. Validation

The implementation should demonstrate that:

- The frontend uses Angular with TypeScript.
- Navigation operates within the SPA.
- Features use reusable components and services.
- Presentation, state management, and data access remain separated.
- Backend communication uses Angular's HTTP mechanisms.
- Three.js integrates within the SPA.
- Additional abstractions are introduced only when justified by feature requirements.
