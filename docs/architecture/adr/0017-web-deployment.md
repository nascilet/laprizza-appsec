# **ADR-0017: Web Application Hosting and Reverse Proxy Architecture**

**Status:** Accepted  
**Decision Scope:** Web Application Deployment and Request Routing

## **1. Context and Problem**

The LaPrizza system includes an Angular Single-Page Application (SPA) and a Node.js/Express Backend REST API.

During development, Angular runs on its development server and uses a proxy to forward `/api` requests to Express.

In the deployed environment, the compiled Angular application must be served to web browsers, and API requests must be routed to the backend.

The team plans to deploy the application on the DEI virtual server the application server.

A hosting and request-routing solution is required to support Angular client-side navigation, frontend-to-backend communication, and controlled access to the application.

The team must select an approach that is appropriate for a single-server deployment without introducing unnecessary operational complexity.

## **2. Decision Drivers**

- Support hosting the compiled Angular SPA.
- Support client-side routing and fallback to `index.html`.
- Provide a consistent entry point for frontend and API requests.
- Allow Angular services to use relative `/api` paths.
- Avoid unnecessary cross-origin communication.
- Support controlled exposure of the backend.
- Allow HTTPS configuration within the DEI infrastructure.
- Support request logging and access restrictions.
- Remain compatible with deployment automation.
- Minimize configuration and maintenance complexity.

## **3. Considered Alternatives**

### **Alternative A — Express Serving Both the SPA and REST API**

Use the existing Express application to serve the compiled Angular static files and handle REST API requests through the same HTTP server.

Express would serve the Angular build using static file middleware and provide a fallback to `index.html` for frontend routes.

**Advantages:**
- Reuses the existing backend server.
- Requires no additional web server or reverse proxy.
- Provides a single origin for the SPA and API.
- Supports relative `/api` paths without CORS configuration.
- Reduces the number of processes and configuration files.

**Disadvantages:**
- Couples frontend availability to the Express process.
- Frontend static asset delivery and API execution share the same process.
- Backend restarts also interrupt frontend delivery.
- Public HTTP(S) handling and access restrictions must be configured within Express or through additional infrastructure.

### **Alternative B — Nginx Serving the SPA and Proxying API Requests**

Use Nginx as the client-facing web server.

Nginx would serve the compiled Angular application directly and forward `/api` requests to the Express backend running as a separate process on the same server.

**Advantages:**
- Separates static frontend delivery from backend execution.
- Provides a single origin for the SPA and API.
- Supports Angular client-side routing through a configurable fallback.
- Centralizes request routing, access logging, and HTTP(S) configuration.
- Allows Express to listen on an internal interface.
- Permits frontend static assets to remain available during an Express process restart.

**Disadvantages:**
- Requires installing and configuring an additional web server.
- Introduces reverse-proxy configuration that must be maintained.
- Incorrect path forwarding or SPA fallback rules may cause application failures.
- Requires coordination between Nginx configuration and backend service settings.

### **Alternative C — Caddy Serving the SPA and Proxying API Requests**

Use Caddy as the client-facing web server.

Caddy would serve the compiled Angular application and forward `/api` requests to the Express backend.

**Advantages:**
- Separates static frontend delivery from backend execution.
- Provides a single origin for the SPA and API.
- Supports SPA fallback routing and reverse proxying.
- Offers a relatively concise configuration format.
- Includes integrated HTTPS certificate management when the deployment environment supports it.
- Supports request logging and access controls.

**Disadvantages:**
- Introduces an additional web server that must be installed and maintained.
- Automatic HTTPS certificate provisioning depends on DNS, network accessibility, and certificate authority requirements.
- The team must learn and maintain Caddy-specific configuration.
- Provides no decisive functional advantage over Nginx for the current hosting requirements.

## **4. Decision**

The team adopts **Nginx as the web server and reverse proxy for the LaPrizza Angular SPA and Express Backend REST API**.

The initial deployment will use the DEI virtual server the application server.

The architecture establishes the following responsibilities:

### **Nginx**

Responsible for receiving client HTTP(S) requests, serving the Angular static assets, and forwarding API requests to Express.

Requests for frontend routes will use an SPA fallback to `index.html`.

Requests beginning with `/api` will be forwarded to the Express backend while preserving their original API paths.

Nginx will provide the client-facing entry point and support access logging, network restrictions, and HTTPS configuration.

### **Angular SPA**

Responsible for client-side rendering, navigation, user interactions, and communication with the Backend REST API.

Angular will be compiled into static assets using `npm run build` and served by Nginx.

Frontend API services will use relative URLs, such as `/api/health`, without hardcoding the backend hostname or port.

### **Express Backend**

Responsible for exposing the REST API and enforcing application business rules and authorization.

Express will run in its own container on the application server, as defined in ADR-0020.

Nginx will forward API requests to the backend service through the internal Docker network, using its service name (for example, `http://backend:3000`).

The Express port will not be published to the host or directly exposed to external clients.

### **Development and Deployment Routing**

During local development, the Angular development proxy will forward `/api` requests to `http://localhost:3000`.

In the deployed environment, Nginx will forward `/api` requests to the backend service on the internal Docker network of the application server.

The Angular application will use the same relative API paths in both environments.

Containerization and database hosting are defined in ADR-0020, and deployment automation in ADR-0018. Backup strategies are outside the scope of this decision.

## **5. Rationale**

The main reason for this decision is that **LaPrizza benefits from separating static frontend delivery from backend execution while maintaining a single entry point for browser requests**.

Express alone would be a valid and simpler solution for the current project scale.

However, serving the Angular build through a dedicated web server allows the frontend to remain available independently of the Express process and centralizes client-facing routing and HTTP(S) configuration.

Both Nginx and Caddy satisfy these requirements.

Caddy offers convenient configuration and integrated certificate management, but its automatic HTTPS capabilities depend on the DEI network and certificate environment.

Nginx was selected as a mature, widely documented solution with explicit configuration for static asset delivery, reverse proxying, request logging, and access restrictions.

The selected approach does not require distributing the application across multiple servers and remains compatible with the planned deployment on the application server.

The team therefore prioritizes **clear operational responsibilities, consistent API routing, and manageable infrastructure complexity**.

## **6. Consequences**

### **Positive**

- Clear separation between frontend hosting and backend execution.
- Single origin for Angular and API requests.
- Consistent relative `/api` paths across development and deployment.
- Angular static assets can remain available when Express is restarted.
- Centralized configuration of client-facing routing and logging.
- Support for SPA fallback routing.
- Backend access can be restricted to the internal Docker network.
- Compatibility with future deployment automation.

### **Negative and Risks**

- Nginx introduces an additional component to configure and maintain.
- Incorrect reverse-proxy rules may break API communication.
- Incorrect SPA fallback configuration may break direct navigation or page refreshes.
- HTTPS and network restrictions require explicit configuration and validation.
- The single-server deployment remains a single point of failure.
- Nginx and Express configuration must remain consistent.
- Deployment procedures must account for both static frontend assets and backend processes.

## **7. Architectural Impact**

The **High-Level Deployment View** should identify Nginx as the client-facing web server on the DEI server the application server.

The **Deployment Diagram** should distinguish:

- Browser-to-Nginx HTTP(S) communication.
- Nginx delivery of compiled Angular static assets.
- Nginx-to-Express communication through the internal Docker network (ADR-0020).
- The separation between client-facing and internal application endpoints.

The **High-Level Module Uses View** should remain consistent with the logical dependency between the Angular frontend and the Backend REST API.

Frontend API services will continue to use relative `/api` paths, independently of the deployment hostname.

This decision does not modify the component-based frontend architecture defined in ADR-0011.

Database deployment and service orchestration are documented in ADR-0020, and the deployment pipeline in ADR-0018.

## **8. Validation**

The implementation should demonstrate that:

- Nginx serves the Angular production build.
- Angular client-side routes work when accessed directly and after a browser refresh.
- Requests to `/api/health` are forwarded correctly to Express.
- Nginx preserves the intended API request paths.
- Angular communicates with the backend using relative `/api` URLs.
- Frontend and API requests use the same origin in the deployed environment.
- Express is reachable only through the internal Docker network.
- External clients cannot directly access the Express backend port.
- Nginx access logging and applicable network restrictions work as configured.
- HTTPS operates correctly when configured for the deployment environment.
- The selected configuration can be reproduced on the application server.
