# ADR-0018: Automated CI/CD with GitHub Actions

**Status:** Accepted

**Decision Scope:** Continuous Integration, Automated Deployment, and Deployment Validation

## 1. Context and Problem

The LaPrizza project requires an automated Continuous Integration and Continuous Deployment (CI/CD) strategy to validate and deploy its application components.

The system consists of an Angular SPA, a Node.js/Express backend, a SWI-Prolog planning service, and MongoDB persistence.

The target deployment environment is the DEI virtual server the application server, operating within a restricted institutional network.

The selected solution must support automated testing, reproducible builds, versioned deployment artifacts, deployment validation, execution logs, configurable scheduling, and rollback.

The project source code is maintained in GitHub, where an initial CI workflow already exists.

## 2. Decision Drivers

- Integrate directly with the existing GitHub repository.
- Automate validation for frontend, backend, and planning components.
- Prevent deployment when required validation fails.
- Support independent component builds and tests.
- Produce identifiable, reproducible deployment artifacts.
- Support controlled deployment to the DEI infrastructure.
- Preserve test results and deployment logs.
- Support configurable deployment schedules.
- Enable rollback to a previously validated release.
- Protect deployment credentials and sensitive configuration.
- Minimize operational complexity.

## 3. Considered Alternatives

### Alternative A — GitHub Actions

Use GitHub Actions to coordinate CI/CD workflows, with GitHub-hosted runners executing CI jobs and an authorized deployment mechanism operating within the DEI network.

**Advantages:**
- Native integration with the existing repository.
- Automated execution on Pull Requests and branch updates.
- Independent jobs for different technology stacks.
- Centralized workflow logs and test results.
- Support for Docker image publication.
- GitHub Environments and deployment approvals.
- Configurable manual and scheduled workflows.

**Disadvantages:**
- Depends on GitHub Actions availability and repository execution limits.
- Requires a secure deployment mechanism compatible with DEI network restrictions.
- Workflow configuration and credentials must be maintained.

### Alternative B — Azure Pipelines

Use Azure Pipelines with Microsoft-hosted CI agents and a self-hosted deployment agent inside the DEI network.

**Advantages:**
- Supports automated CI/CD workflows.
- Provides versioned artifacts and execution logs.
- A Microsoft-hosted test pipeline was successfully executed.
- Connectivity tests confirmed outbound HTTPS access from the CI runner host to Azure DevOps services.

**Disadvantages:**
- Introduces an additional platform alongside GitHub.
- Requires repository integration and separate pipeline administration.
- Adds operational complexity without a decisive advantage now that GitHub Actions is available.

### Alternative C — Shell Scripts and systemd

Use shell scripts and systemd services or timers to execute validation and deployment directly on the DEI infrastructure.

**Advantages:**
- Can operate within the institutional infrastructure.
- Uses standard Linux tools.
- Supports configurable scheduling.

**Disadvantages:**
- Requires custom orchestration and reporting.
- Artifact management and rollback require additional implementation.
- Provides less direct integration with Pull Requests and repository checks.

## 4. Decision

The team adopts **GitHub Actions as the primary CI/CD automation platform**.

The implementation will separate Continuous Integration from Continuous Deployment.

### Continuous Integration

GitHub-hosted runners will execute independent validation jobs for the main application components.

**Frontend:**
- Install dependencies using `npm ci`.
- Execute automated tests.
- Build the Angular application.

**Backend:**
- Install dependencies using `npm ci`.
- Execute automated tests.
- Validate backend functionality using an isolated MongoDB test service.

**Planning Service:**
- Validate SWI-Prolog modules.
- Execute automated Prolog tests when available.

Required validation jobs must succeed before changes can be merged into the protected main branch.

### Build and Artifact Publication

Validated application components will be packaged into Docker images.

Images will be identified using immutable commit-based version identifiers and published to GitHub Container Registry (GHCR).

The same validated images will be used during deployment without rebuilding application source code on the deployment server.

### Continuous Deployment

Deployment will target the DEI virtual server the application server.

GitHub Actions will coordinate deployment using an authorized mechanism capable of operating within the restricted institutional network.

The preferred approach was SSH-based deployment when network connectivity permits, or a dedicated self-hosted runner otherwise. GitHub-hosted runners cannot reach the private DEI network, and self-hosted runners are disabled in the organization, so the deployment mechanism is **pull-based**, as defined in ADR-0021: GitHub Actions validates and publishes the images and marks the validated release, and the server retrieves and deploys it.

The deployment process will:

- Retrieve the selected validated image versions.
- Apply the appropriate environment configuration.
- Deploy the application using Docker Compose.
- Execute health checks and smoke tests.
- Record the deployed version and validation results.
- Report deployment success only after required checks pass.

### Scheduling and Execution

The workflows will support:

- Pull Request validation.
- Automatic CI execution on relevant branch updates.
- Manual execution of validation and publication using `workflow_dispatch`.
- Configurable scheduled validation or deployment workflows.

Deployment scheduling, manual deployment, and rollback are performed on the server, as defined in ADR-0021.

### Security

Image publication uses the temporary workflow token (`GITHUB_TOKEN`). The deployment server uses a read-only registry token stored on the server (ADR-0021).

Sensitive application configuration will remain separate from the source repository and published Docker images.

Deployment permissions will follow the principle of least privilege.

## 5. Rationale

GitHub Actions was selected because it integrates directly with the existing development workflow and avoids introducing a second CI/CD platform.

An earlier investigation identified a billing-related restriction affecting GitHub Actions. During that period, Azure Pipelines was evaluated and successfully executed test jobs.

The GitHub Actions restriction has since been resolved, making GitHub Actions available for the project.

The team therefore prefers GitHub Actions due to its native repository integration, automated Pull Request validation, container publication capabilities, and reduced platform management overhead.

The deployment mechanism must still respect the private network restrictions of the DEI infrastructure.

## 6. Consequences

### Positive

- Centralized source control and CI/CD management.
- Automated validation of all application components.
- Independent component-specific CI jobs.
- Reproducible, versioned Docker artifacts.
- Controlled deployment to the DEI environment.
- Traceable deployment history.
- Support for automated validation, scheduling, and rollback.
- Reduced dependency on additional CI/CD platforms.

### Negative and Risks

- GitHub Actions becomes a dependency of the development and deployment workflow.
- The DEI network may require a self-hosted deployment runner.
- Docker images and deployment configurations require maintenance.
- Deployment credentials and runner permissions must be secured.
- Failed deployments require explicit recovery procedures.
- GitHub-hosted CI and DEI-hosted deployment must remain compatible.

## 7. Architectural Impact

The High-Level Deployment View must identify:

- GitHub as the source repository.
- GitHub Actions as the CI/CD automation platform.
- GitHub-hosted runners executing CI jobs.
- GitHub Container Registry storing versioned Docker images.
- The authorized deployment mechanism within the DEI infrastructure.
- Docker Compose managing the deployed services on the application server.
- Nginx providing the client-facing application entry point.
- Express providing the backend REST API.
- SWI-Prolog providing planning functionality.
- MongoDB providing persistent storage.

The deployment pipeline must remain consistent with ADR-0017 and the repository and containerization decisions.

## 8. Validation

The implementation must demonstrate that:

- GitHub Actions executes automatically for Pull Requests.
- Frontend and backend tests execute successfully.
- Prolog validation executes when the corresponding modules and tests are available.
- Failed required tests prevent deployment.
- Docker images can be built and published with identifiable versions.
- The deployment mechanism can securely access the DEI environment.
- The selected images can be deployed reproducibly.
- Health checks and smoke tests validate the deployed application.
- Deployment logs and test results are retained.
- Manual and scheduled execution can be configured.
- The deployed application version can be identified.
- Rollback restores a previously validated version.
- Sensitive credentials are not exposed.
- Institutional network restrictions remain enforced.

**Current validation status:** Validated (November 2026). Validation jobs run on Pull Requests, on `main`, and on `release`; images are published to GHCR with commit-based tags only for versions promoted to `release` and only after validation succeeds; the validated release is deployed automatically to the application server by the mechanism of ADR-0021, and failed deployments were reported as failed and the previous version restored. All validation jobs (backend, frontend, planning service, and infrastructure) are blocking. Evidence: [SYS01](../../user-stories/SYS/SYS01/README.md).
