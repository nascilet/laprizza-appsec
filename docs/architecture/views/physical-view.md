# Physical View — Deployment Diagram

## 1. Purpose

The Physical View describes the deployment architecture of the LaPrizza Information System, identifying the physical and virtual execution environments, deployed software artifacts, communication paths, and deployment infrastructure.

It complements the logical architectural views by illustrating **where the system executes, how its containers are deployed, and how application releases are distributed and managed**.

The view represents the deployment of the Angular Web Application, Node.js Backend API, SWI-Prolog AI Planning Service, and MongoDB database on the DEI virtual server.

It also identifies the supporting infrastructure used for container orchestration, persistent storage, continuous integration, container image distribution, and automated deployment.

The view is represented through a UML Deployment Diagram.

## 2. Primary Presentation

The following UML Deployment Diagram illustrates the physical deployment structure of LaPrizza, including the client environment, DEI virtual server, application containers, persistent storage, and GitHub infrastructure.

![LaPrizza Physical View](../diagrams/svg/laprizza_deployment.svg)

**PlantUML source:** [physical-view.puml](../diagrams/puml/laprizza_deployment.puml)

The diagram represents deployment nodes, execution environments, software artifacts, and communication relationships.

It focuses on the deployment topology and infrastructure responsibilities rather than the internal organization of application components or domain concepts.

## 3. Element Catalog

### 3.1 Deployment Nodes and Execution Environments

The LaPrizza deployment architecture is organized into four main environments: the Client Device, the production server the application server, the CI/CD runner server the deployment runner host, and GitHub Infrastructure.

| Node / Environment | Type / Technology | Responsibility |
|---|---|---|
| **Client Device** | UML Device | Represents the user's device used to access LaPrizza. |
| **Web Browser** | Execution Environment | Executes the Angular Single-Page Application. |
| **DEI Virtual Server — app-server** | Virtual Server | Hosts the LaPrizza application infrastructure and deployment management mechanisms. |
| **Docker Engine / Docker Compose** | Container Runtime / Orchestration | Executes and coordinates the application containers. |
| **Proxy Container** | Docker Container | Only published container (port 8080). Runs a fixed Nginx image with the entry-proxy configuration of the release, so a deployment reloads it instead of recreating it (SYS12, ADR-0031). |
| **Nginx Entry Proxy** | Nginx | Applies the network allowlist, forwards API requests to the backend and balances the SPA over the frontend replicas, with passive health checks. |
| **Frontend Containers (2 replicas)** | Docker Container | Host the Nginx web server and Angular distribution; not published (SYS12). |
| **Nginx Web Server** | Nginx | Serves the Angular application, with the fallback to `index.html` for SPA routes. |
| **Backend Container** | Docker Container | Hosts the Node.js runtime and LaPrizza Backend API. |
| **Node.js Runtime** | Node.js | Executes the Express REST API. |
| **Planning Container** | Docker Container | Hosts the AI Planning Service. It has no published port and is only reachable inside the Compose network. |
| **SWI-Prolog Runtime** | SWI-Prolog | Executes planning rules and calculations. |
| **Database Container** | Docker Container | Hosts the MongoDB database. |
| **MongoDB 7 — Replica Set rs0** | MongoDB | Provides persistent application data storage. |
| **Persistent Storage** | Docker Volume and host folder | Preserves MongoDB data and the shared resources folder independently of the container lifecycle. |
| **Deployment Management** | Restricted SSH interface and scripts | Executes deployments requested by the runner, tracks the deployed revision, and rolls back failed deployments. |
| **DEI Virtual Server — deploy-runner** | Virtual Server | Hosts the GitHub Actions self-hosted runner, separate from production (ADR-0022). |
| **GitHub Actions Self-Hosted Runner** | Execution Environment, label `laprizza-deploy` | Runs the CD deployment job and holds the SSH deployment identity. |
| **GitHub Infrastructure** | External Cloud Infrastructure | Hosts CI workflows and the container image registry. |
| **GitHub Actions** | CI Environment | Builds and validates application artifacts and container images. |
| **GitHub Container Registry** | GHCR | Stores versioned Docker images used for deployment. |

The Client Device executes the frontend application through a web browser.

The DEI Virtual Server hosts the application containers and deployment management infrastructure.

GitHub Infrastructure provides the external continuous integration and image distribution capabilities required by the deployment process.

### 3.2 Deployed Software Artifacts

The deployment diagram identifies the main software artifacts associated with each execution environment.

| Artifact | Deployment Location | Responsibility |
|---|---|---|
| **Angular SPA (Three.js)** | Web Browser | Executes the client-side application and interactive 3D functionality. |
| **Angular Distribution — HTML / CSS / JavaScript** | Nginx Web Server | Contains the compiled frontend application served to clients. |
| **nginx.conf** | Nginx Web Server (replicas) | Serves the static files of the SPA. |
| **proxy.conf** | Nginx Entry Proxy (bind mount, from the deployment bundle) | Defines the allowlist include, the `/api` proxy and the balancing of the SPA replicas (SYS12). |
| **start-proxy.sh** | Nginx Entry Proxy (bind mount, from the deployment bundle) | Starts Nginx and reloads it when the replica addresses change (SYS12). |
| **allowed-clients.conf** | Nginx Entry Proxy (bind mount) | Lists the client networks allowed to access the application (SYS02, SYS03). |
| **LaPrizza Backend — Express REST API** | Node.js Runtime | Implements backend application functionality and REST endpoints. |
| **AI Planning Service — Prolog Rules & Knowledge** | SWI-Prolog Runtime | Implements BOM and requirements planning calculations. |
| **LaPrizza Database** | MongoDB Runtime | Stores persistent application information. |
| **mongodb-data Docker Volume** | Persistent Storage | Preserves database data across container recreation. |
| **Shared Resources Folder** | Persistent Storage, mounted at `/app/shared` | Stores the shared restaurant documents (SYS04). |
| **Restricted SSH Interface — laprizza-ssh-deploy** | Deployment Management | Accepts only connectivity checks, the deployed revision query, and the deployment of a given commit SHA. |
| **deploy.sh** | Deployment Management | Pulls the images, deploys them, runs health checks and smoke tests, and rolls back on failure. |
| **Deployed Revision Tracking & Rollback** | Deployment Management | Records the deployed commit and the release history used for rollback. |
| **docker-compose.yml** | Deployment Management | Defines the container-based deployment configuration. |
| **CI Workflow — ci.yml** | GitHub Actions | Validates every component and publishes the release images. |
| **CD Workflow — cd.yml** | GitHub Actions | Promotes validated release images and dispatches the deployment job. |
| **SSH Deployment Identity** | Self-Hosted Runner | Authenticates the runner to the restricted SSH interface on the application server. |
| **Versioned Docker Images — Frontend / Backend / Planning / Infra** | GitHub Container Registry | Provides versioned container images for deployment. |

These artifacts represent deployable software, configuration files, and deployment automation resources.

The diagram distinguishes the frontend distribution served by Nginx from the Angular application executed in the user's browser.

### 3.3 Application Communication Relationships

The following table describes the application communication relationships represented in the deployment diagram.

| Source | Destination | Protocol / Mechanism | Purpose |
|---|---|---|---|
| Web Browser | Nginx Entry Proxy | HTTP(S), container port 8080 | Accesses the Web Application. |
| Nginx Entry Proxy | Nginx Web Server (replicas) | HTTP, port 8080 | Balances the SPA over the two replicas; a failed request is retried on the other replica (SYS12). |
| Nginx Entry Proxy | Node.js Runtime | HTTP / JSON, `/api`, port 3000 | Forwards API requests to the Backend API. |
| Node.js Runtime | MongoDB | MongoDB Protocol, TCP port 27017 | Reads and writes persistent application data. |
| Node.js Runtime | SWI-Prolog Runtime | HTTP / JSON, port 8000 | Requests planning calculations and receives the results (AI05). |
| SWI-Prolog Runtime | Node.js Runtime | HTTP / JSON, port 3000, service token | Retrieves the planning data (AI06). |
| MongoDB | Persistent Storage | Docker Volume | Stores persistent database data. |
| Node.js Runtime | Persistent Storage | Bind mount, `/app/shared` | Reads and writes the shared resources (SYS04). |

The Web Browser communicates with the Nginx entry proxy to obtain the frontend application and access backend functionality.

The entry proxy is the only published container: it applies the network allowlist, balances the SPA over the frontend replicas and forwards API requests to the Node.js Backend API.

The Backend API communicates with MongoDB for persistence. The SWI-Prolog service retrieves its planning data from the Backend API, which requests the calculations from it.

The AI Planning Service does not communicate directly with MongoDB in the represented architecture.

The port numbers identify container-side communication endpoints and do not, by themselves, specify the complete host-level network exposure configuration.

### 3.4 Deployment and CI/CD Relationships

The deployment diagram also identifies the interactions supporting continuous integration and automated deployment.

| Source | Destination | Protocol / Mechanism | Purpose |
|---|---|---|---|
| CI Workflow | GitHub Container Registry | Container image publishing | Publishes validated, SHA-tagged images. |
| CD Workflow | GitHub Container Registry | Image tagging | Verifies and promotes the release images. |
| CD Workflow | Self-Hosted Runner | GitHub Actions / HTTPS | Dispatches the deployment job. |
| Self-Hosted Runner | Restricted SSH Interface | Restricted SSH | Queries the deployed revision and deploys a given commit SHA. |
| Deployment Management | GitHub Container Registry | HTTPS | Pulls the validated images. |
| Deployment Management | Docker Engine / Docker Compose | Docker Compose | Deploys, validates, and manages the containers, including rollback. |

The CI/CD process separates image creation and publication from deployment execution.

GitHub Actions builds, validates, and publishes the container images. The deployment job runs on a self-hosted runner on the deployment runner host, outside production, and can only ask the application server for its deployed revision or to deploy a given commit, through a restricted SSH command (ADR-0022). The production server pulls the images and applies the deployment itself.

### 3.5 Deployment Interfaces

The following table summarizes the principal interfaces between deployment elements.

| Element | Provided Interface | Required Interface |
|---|---|---|
| **Web Browser** | Client-side application execution | HTTP(S) access to the entry proxy |
| **Nginx Entry Proxy** | Single entry point, SPA balancing and API reverse proxy | Frontend replicas; Backend API HTTP interface |
| **Nginx Web Server** | Frontend delivery | Angular distribution |
| **Node.js Runtime** | Express REST API | MongoDB connection; AI Planning Service HTTP interface |
| **SWI-Prolog Runtime** | Planning HTTP / JSON interface | Backend planning data endpoints |
| **MongoDB** | Database persistence interface | Persistent storage |
| **Docker Engine / Docker Compose** | Container execution and lifecycle management | Container images and deployment configuration |
| **Deployment Management** | Restricted SSH deployment commands | GHCR access; Docker Compose |
| **Self-Hosted Runner** | Deployment job execution | GitHub Actions; restricted SSH access to the application server |
| **GitHub Actions** | Build and validation workflows | Source code and container registry publishing access |
| **GitHub Container Registry** | Versioned container image distribution | Published Docker images |

These interfaces represent deployment-level communication and execution responsibilities.

They do not define individual application endpoints, database schemas, or internal software component interfaces.

## 4. Architectural Decisions and Constraints

### 4.1 Container-Based Deployment

LaPrizza uses Docker containers to package and execute its main application services.

The deployment architecture separates the system into four logical containers:

- **Proxy Container:** the entry point; applies the allowlist, balances the SPA and forwards `/api`.
- **Frontend Containers (two replicas):** serve the Angular distribution through Nginx.
- **Backend Container:** executes the Node.js / Express REST API.
- **Planning Container:** executes the SWI-Prolog AI Planning Service.
- **Database Container:** hosts MongoDB.

Docker Compose coordinates the container-based deployment on the DEI Virtual Server.

This separation establishes explicit execution boundaries between frontend delivery, backend application processing, planning calculations, and database persistence.

The containers remain part of the same LaPrizza Information System.

### 4.2 Frontend Hosting and Reverse Proxy

The Angular Web Application is compiled into static HTML, CSS, and JavaScript artifacts.

These artifacts are hosted by Nginx in two Frontend Container replicas, so that the interface stays available when one of them fails (SYS12, ADR-0031).

The user's browser retrieves and executes the Angular SPA, including its Three.js visualization functionality.

An Nginx entry proxy, running a fixed Nginx image with the configuration carried by each release, receives every request. It balances the SPA over the replicas with passive health checks and forwards requests targeting the `/api` path to the Backend API.

This arrangement provides a common application entry point while keeping frontend delivery and backend execution in separate containers.

### 4.3 Backend Execution and Service Integration

The Backend Container executes the LaPrizza Express REST API using the Node.js runtime.

The backend is responsible for application operations, business workflows, persistence coordination, and integration with the AI Planning Service.

It communicates with MongoDB through the MongoDB protocol and with SWI-Prolog through HTTP / JSON.

The deployment topology preserves the separation between application processing, planning computation, and persistent data storage.

The internal components of the Backend API are described in the corresponding backend component views.

### 4.4 AI Planning Service Isolation

The AI Planning Service executes within a dedicated Planning Container using SWI-Prolog.

It performs BOM and requirements planning calculations.

It is only reachable inside the Compose network; it has no published port.

The planning service has no database access: it retrieves the data required for its calculations from read-only backend endpoints, authenticated with a service token (AI06).

This separation prevents application persistence responsibilities from being coupled to the planning implementation technology.

The corresponding logical integration is described in the Backend Planning & Optimization Component View.

### 4.5 MongoDB Persistence

MongoDB 7 executes within the Database Container and is represented as a single-node replica set named `rs0`.

The database stores persistent LaPrizza application information.

A dedicated `mongodb-data` Docker volume provides persistent storage independently of the database container lifecycle.

This separation allows database data to remain available across container recreation or replacement, provided that the persistent volume is retained.

The Backend API accesses MongoDB through its persistence mechanisms.

The Web Application and AI Planning Service do not access the database directly.

### 4.6 Continuous Integration and Container Image Distribution

GitHub Actions provides the continuous integration environment responsible for building and validating application artifacts.

Validated Docker images are published to GitHub Container Registry.

GHCR acts as the distribution point for versioned application images.

The DEI Virtual Server retrieves the required images when executing deployment operations.

This separation keeps build and validation responsibilities within the CI environment while deployment execution remains under the control of the target server.

### 4.7 Automated Deployment through a Self-Hosted Runner

The CD workflow runs every Sunday at 22:00 UTC or on manual dispatch (ADR-0022). Its deployment job runs on the self-hosted runner on the deployment runner host.

The runner checks the revision deployed on the application server and, only when a newer validated release exists, requests its deployment through a restricted SSH interface that accepts no other commands.

On the application server, `deploy.sh` pulls the images from GHCR, applies `docker-compose.yml`, runs health checks and smoke tests, records the deployed revision, and restores the previous version when the deployment fails. A failed deployment is reported as a failed GitHub Actions job.

The production server never executes GitHub Actions workflow code, and runtime secrets stay on it. The former systemd polling timer (ADR-0021) is disabled.

### 4.8 Deployment Boundaries and Network Communication

The deployment architecture distinguishes four principal execution boundaries:

- **Client Device:** executes the browser-based Angular application.
- **DEI Virtual Server the application server:** hosts the application containers, persistent storage, and deployment management mechanisms.
- **DEI Virtual Server the deployment runner host:** hosts the self-hosted deployment runner.
- **GitHub Infrastructure:** provides CI workflows and container image distribution.

Application communication occurs through HTTP(S), HTTP / JSON, and the MongoDB protocol.

Deployment communication uses HTTPS for image retrieval, restricted SSH between the runner and the production server, and Docker Compose for local container management.

The diagram identifies the relevant communication paths without specifying every network configuration detail, firewall rule, or host-level port mapping.

### 4.9 Separation Between Logical and Physical Architecture

The Physical View complements the system's logical architectural views.

The Container View identifies the main deployable application containers and their responsibilities.

The Component Views describe the internal logical organization of the Web Application and Backend API.

The Physical View identifies the execution environments, deployed artifacts, and infrastructure relationships required to host those containers.

This separation avoids mixing internal software component responsibilities with deployment topology and infrastructure configuration.

## 5. Related Documentation

- [System Context View](01-system-context.md) — identifies the system boundary and external interactions.
- [Container View](03-container.md) — identifies the main application containers and their communication relationships.
- [Backend Authentication & Customer Management Component View](backend-authentication-customer-management-view.md) — describes backend authentication, user management, and customer management components.
- [Backend Product & Pizza Catalogue Component View](backend-product-pizza-catalogue-view.md) — describes backend product, catalogue, and pizza configuration components.
- [Backend Restaurant Operations Component View](backend-restaurant-operations-view.md) — describes backend stock, kitchen, order, and preparation management components.
- [Backend Planning & Optimization Component View](backend-planning-optimization-view.md) — describes backend planning coordination and integration with the AI Planning Service.
- [Frontend Customer Experience Component View](frontend-customer-experience-view.md) — describes customer-facing Angular components.
- [Frontend Restaurant Operations Component View](frontend-restaurant-operations-view.md) — describes restaurant management and operational frontend components.
- [Frontend Security Component View](frontend-security-view.md) — describes frontend authentication, route protection, and CSRF handling.
- [Frontend User Administration Component View](frontend-user-administration-view.md) — describes user administration frontend components.
- [ADR-0013: AI Planning Service](../adr/0013-ai-planning-service.md) — defines the architectural integration with the SWI-Prolog planning service.