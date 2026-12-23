# ADR-0020: Containerized Deployment with Docker Compose

**Status:** Accepted

**Decision Scope:** Application Containerization, Runtime Isolation, and Deployment Orchestration

## 1. Context and Problem

The LaPrizza system consists of an Angular Single-Page Application, a Node.js/Express Backend REST API, a SWI-Prolog planning service, and MongoDB persistence.

These components use different technologies and have distinct runtime dependencies, configuration requirements, and execution lifecycles.

The team plans to deploy the integrated application on the DEI virtual server the application server, within a restricted institutional network.

The deployment solution must support reproducible execution, isolation of component dependencies, controlled service communication, persistent data storage, and integration with the automated CI/CD strategy defined in ADR-0018.

The team must select a deployment approach that supports independently executable application components without introducing unnecessary infrastructure or operational complexity.

## 2. Decision Drivers

- Support deployment of the integrated application on a single DEI virtual server.
- Ensure reproducible application execution across environments.
- Isolate runtime dependencies between application components.
- Support independently executable frontend, backend, and planning services.
- Provide controlled internal communication between services.
- Prevent unnecessary external exposure of internal services.
- Support persistent MongoDB storage.
- Integrate with GitHub Actions and versioned deployment artifacts.
- Support automated deployment validation and rollback.
- Allow environment-specific configuration without modifying application source code.
- Minimize deployment and infrastructure maintenance complexity.
- Remain compatible with DEI network and infrastructure restrictions.

## 3. Considered Alternatives

### Alternative A — Direct Host Deployment with systemd

Install and execute the application components directly on the DEI virtual server.

Nginx would serve the compiled Angular application, while the Express backend and SWI-Prolog planning service would run as separate systemd-managed processes.

MongoDB would run as an installed database service.

**Advantages:**

- Uses standard Linux service management tools.
- Avoids introducing a container runtime.
- Provides direct control over application processes and host resources.
- Can be sufficient for a small, single-server deployment.
- Integrates with existing Nginx and systemd tooling.

**Disadvantages:**

- Requires installing and maintaining multiple runtime environments on the host.
- Application dependencies may conflict with host packages or other services.
- Reproducing the environment requires additional configuration and documentation.
- Updates and rollback require explicit management of installed dependencies and application releases.
- Service configuration and environment isolation must be managed individually.
- Increases the risk of environment-specific deployment issues.

### Alternative B — Docker Containers with Docker Compose

Package the application components into separate Docker images and use Docker Compose to define and manage the integrated deployment.

The deployment configuration would describe the application services, internal networks, persistent volumes, and required runtime settings.

**Advantages:**

- Isolates component runtime dependencies.
- Provides reproducible application environments.
- Supports independently executable application services.
- Defines service configuration and networking declaratively.
- Simplifies deployment of the integrated application on a single server.
- Supports versioned Docker images and reproducible releases.
- Integrates with GitHub Actions and container registries.
- Allows application services to be updated without reinstalling host-level dependencies.
- Supports persistent volumes for database storage.

**Disadvantages:**

- Requires installing and maintaining Docker and Docker Compose.
- Introduces container image management and registry dependencies.
- Requires careful configuration of networking, volumes, and secrets.
- Container orchestration does not automatically provide database backups or application-level recovery.
- Deployment failures and rollback procedures still require explicit implementation.

### Alternative C — Kubernetes-Based Deployment

Package the application components into containers and deploy them using Kubernetes.

Kubernetes would manage service execution, networking, configuration, and application updates.

**Advantages:**

- Supports advanced container orchestration.
- Provides service health management and restart capabilities.
- Supports declarative deployments and rollout strategies.
- Can support horizontal scaling and multi-node environments.
- Offers extensive ecosystem tooling for deployment and observability.

**Disadvantages:**

- Introduces substantial configuration and operational complexity.
- Requires additional infrastructure knowledge and maintenance.
- May require resources or privileges unavailable on the DEI virtual server.
- Provides limited practical benefit for a small, single-server deployment.
- Increases the effort required to implement and validate the Sprint 2 deployment requirements.

## 4. Decision

The team adopts **Docker containers managed by Docker Compose** as the deployment and runtime orchestration strategy for the LaPrizza application.

The initial deployment will target the DEI virtual server the application server.

the application server is an unprivileged LXC container in which DEI configured Docker with the `fuse-overlayfs` storage driver, and its CPU exposes the AVX instructions required by MongoDB 5.0 or later. An earlier candidate, the CI runner host, was discarded because Docker could not mount overlay filesystems in it (unprivileged container without nesting) and its CPU does not expose AVX.

Each main application component will execute in an isolated container, while Docker Compose will define the integrated runtime environment.

### Application Services

The deployment will include the following services:

- **Frontend:** An Nginx container serving the compiled Angular SPA and forwarding API requests to the backend, as established in ADR-0017.
- **Backend:** A Node.js/Express container providing the REST API, authentication, authorization, and business functionality.
- **Planning Service:** A SWI-Prolog container exposing planning functionality through documented HTTP/JSON interfaces.
- **Database:** A MongoDB container providing persistent business data storage. This container is the production database; MongoDB Atlas is used only for development.

The backend will remain a modular monolith, as established in ADR-0001.

The planning service will remain independently executable and will not directly access MongoDB.

### Container Images

Application images will be built through the CI/CD process defined in ADR-0018.

The frontend, backend, and planning service will have separate Docker images.

Images will be identified using immutable version references, such as Git commit identifiers or image digests.

Validated images will be published to GitHub Container Registry (GHCR).

The deployment server will retrieve the selected images rather than rebuilding application source code during deployment.

Base images and third-party dependencies will be selected from trusted sources and updated according to project maintenance requirements.

### Docker Compose Configuration

Docker Compose will define:

- Application services and their container images.
- Required internal networks.
- Persistent volumes.
- Environment-specific configuration.
- Health checks where supported.
- Restart policies.
- Required port mappings.

The deployment configuration will be maintained in the common project repository.

Environment-specific secrets and sensitive configuration will not be committed to source control.

### Service Networking

Application services will communicate through Docker-managed internal networks using service names.

Nginx will forward `/api` requests to the Express backend.

The backend will communicate with the planning service through authorized REST interfaces.

The backend will access MongoDB through its configured database connection.

Only the client-facing web entry point will publish ports intended for access from authorized client networks.

The backend, planning service, and database will not publish ports for direct external client access.

Internal network isolation will complement, rather than replace, application-level authentication and authorization.

### Persistent Storage

MongoDB will run as a single-node replica set, because the backend uses MongoDB transactions, which require a replica set. The CI workflow uses the same configuration.

MongoDB data will be stored in a persistent Docker volume or another approved persistent storage location.

Application container replacement must not delete persistent business data.

Database backup, retention, and restoration procedures will be defined and validated separately.

Docker volumes alone will not be considered a backup mechanism.

### Configuration and Secrets

Runtime configuration will be supplied through environment-specific configuration files, environment variables, or an approved secrets mechanism.

Sensitive information, including database credentials and authentication secrets, will remain outside the source repository and container images.

Configuration files containing secrets will have restricted access permissions on the deployment server.

Application images will remain environment-independent wherever practical.

### Deployment and Rollback

GitHub Actions validates and publishes the images according to ADR-0018. The deployment itself runs on the server, started by a systemd timer, as defined in ADR-0021.

The deployment process will:

1. Select the validated application image versions.
2. Retrieve the required images from GHCR.
3. Apply the appropriate Docker Compose configuration.
4. Start or update the application services.
5. Execute post-deployment health checks and smoke tests.
6. Record the deployed versions and validation results.

Deployment will only be considered successful when the required validation checks pass.

The deployment procedure will retain sufficient release metadata to identify the previously validated application image versions and configuration.

Rollback will restore a previously validated application release and repeat the required health checks.

Database schema or data changes must be considered separately, as restoring earlier application images does not automatically reverse persistent data changes.

## 5. Rationale

The main reason for this decision is that **Docker Compose provides reproducible execution and dependency isolation while remaining appropriate for LaPrizza's single-server deployment environment**.

The application combines several technologies with different runtime requirements.

Direct host deployment would require installing and maintaining these runtimes and their dependencies on the application server, increasing the risk of configuration differences and deployment failures.

Containerization allows each component to maintain its required runtime environment without depending on globally installed application libraries.

Docker Compose provides a declarative description of the integrated system, including service configuration, networking, and persistent storage.

This simplifies environment reproduction and supports the automated deployment of validated images produced by GitHub Actions.

Kubernetes would provide additional orchestration capabilities, but its operational complexity is not justified by the current project scope or the planned single-server deployment.

Docker Compose therefore offers a suitable balance between **reproducibility, component isolation, operational simplicity, and automated deployment support**.

The decision also preserves the architectural boundaries established in the existing ADRs without requiring the application to be distributed across multiple physical servers.

The production database runs in a container on the application server rather than in MongoDB Atlas. This avoids depending on outbound database connectivity from the restricted DEI network, keeps personal data within the institutional infrastructure, and allows the team to control and validate backup and recovery procedures directly.

## 6. Consequences

### Positive

- Reproducible application deployment.
- Isolation of component runtime dependencies.
- Clear separation between executable services.
- Declarative service configuration and networking.
- Simplified deployment of the integrated application.
- Compatibility with GitHub Actions and GHCR.
- Support for identifiable, versioned application releases.
- Reduced dependency on application runtimes installed directly on the host.
- Controlled exposure of internal application services.
- Persistent MongoDB storage across container replacements.
- Support for automated deployment validation and application rollback.

### Negative and Risks

- Docker and Docker Compose must be installed and maintained on the application server.
- Container images require building, publication, and maintenance.
- Registry availability and authentication may affect deployment.
- Incorrect network or volume configuration may cause application failures.
- Persistent data requires separate backup and recovery procedures.
- Application rollback may be incompatible with database changes.
- Container health checks do not replace functional integration tests.
- Docker daemon access must be restricted because it grants significant control over the host.
- The single-server environment remains a single point of failure.
- The team must verify that container execution is permitted by the DEI infrastructure.

## 7. Architectural Impact

The **High-Level Deployment View** must represent the DEI virtual server the application server as the initial deployment environment.

The **Deployment Diagram** must distinguish:

- The Docker host.
- The Nginx frontend container.
- The Express backend container.
- The SWI-Prolog planning service container.
- The MongoDB container.
- Internal Docker networks.
- Client-facing and internal-only ports.
- Persistent database storage.

The intended deployment structure is:

```text
              Authorized Clients
                      |
                    HTTPS
                      |
                      v
              DEI VM: app-server
    +-----------------------------------+
    |          Docker Compose           |
    |                                   |
    |  +-----------------------------+  |
    |  | Nginx + Angular SPA         |  |
    |  | Client-facing entry point   |  |
    |  +-----------------------------+  |
    |                |                  |
    |              /api                 |
    |                v                  |
    |  +-----------------------------+  |
    |  | Express Backend API         |  |
    |  | Modular Monolith            |  |
    |  +-----------------------------+  |
    |          |            |           |
    |          v            v           |
    |  +-------------+ +-------------+  |
    |  | MongoDB     | | SWI-Prolog  |  |
    |  | Persistent  | | Planning    |  |
    |  | Volume      | | Service     |  |
    |  +-------------+ +-------------+  |
    |                                   |
    +-----------------------------------+
```

The **C4 Container Diagram** must continue to represent the logical application containers and their responsibilities.

The Docker deployment containers are runtime packaging units and must not be confused with the logical containers of the C4 model.

The **CI/CD Architecture**, established in ADR-0018, must include container image building, publication, deployment, and validation.

The repository structure, established in ADR-0019, must include the infrastructure configuration required to reproduce the deployment environment.

The web hosting and request-routing responsibilities remain governed by ADR-0017.

## 8. Validation

The implementation should demonstrate that:

- Docker and Docker Compose can operate on the DEI virtual server the application server.
- Each application component can be built into an appropriate Docker image.
- Application images are associated with identifiable versions.
- GitHub Actions can build and publish validated images to GHCR.
- The deployment server can retrieve the required images.
- Docker Compose starts the integrated application reproducibly.
- Nginx serves the Angular production build.
- Nginx forwards `/api` requests correctly to Express.
- The backend communicates with MongoDB through the internal network.
- The backend communicates with the planning service through authorized REST interfaces.
- Internal services are not directly exposed to external clients.
- MongoDB data persists across application container replacements.
- Runtime secrets are not stored in the repository or application images.
- Required health checks and smoke tests execute after deployment.
- Failed deployment validation prevents the release from being reported as successful.
- The deployed image versions and configuration can be identified.
- Rollback restores a previously validated application release.
- Database backup and restoration procedures are documented and tested separately.
- The deployment respects DEI network and infrastructure restrictions.

**Current validation status:** Validated on the application server (November 2026): the frontend, backend, and MongoDB 7 containers run with Docker Compose; only the Nginx entry point publishes a port; MongoDB data persists across container replacements; images are retrieved from GHCR by commit-based version; and failed deployments are rolled back automatically. The planning service container will be added when the service is implemented. Database backup and restoration are addressed by SYS08. Evidence: [SYS01](../../user-stories/SYS/SYS01/README.md).
