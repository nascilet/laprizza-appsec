# ADR-0022: GitHub Actions Deployment via Self-Hosted Runner

**Status:** Accepted

**Decision Scope:** Deployment Automation, Deployment Validation, and Scheduling

## 1. Context and Problem

ADR-0021 adopted pull-based deployment on the DEI server the application server because GitHub-hosted runners could not access the private DEI network and self-hosted runners were disabled by the organization.

The deployment mechanism uses a systemd timer to execute `deploy.sh`, which retrieves validated Docker images from GHCR, deploys them using Docker Compose, performs health checks and smoke tests, and supports automatic rollback.

The organization has since enabled self-hosted GitHub Actions runners. This removes the restriction that originally prevented deployment from being coordinated directly through GitHub Actions.

However, executing GitHub Actions jobs directly on the production server would introduce unnecessary security risks. The team must therefore update the deployment mechanism while preserving the existing deployment script, validation, version tracking, rollback capabilities, and production isolation.

## 2. Decision Drivers

- Integrate automated deployment and its results directly into GitHub Actions.
- Preserve the existing deployment and rollback implementation.
- Operate within DEI network restrictions without requiring inbound access from GitHub.
- Deploy only validated versions explicitly promoted to `release`.
- Keep deployment credentials and runtime secrets protected.
- Avoid executing arbitrary GitHub Actions jobs on the production server.
- Prevent concurrent deployments.
- Respect the GitHub Actions execution limits established for the project.
- Minimize changes to the existing infrastructure.

## 3. Considered Alternatives

### Alternative A — Keep Pull-Based Deployment

Continue using the systemd timer and deployment script defined in ADR-0021.

**Advantages:**
- Already implemented and validated.
- Requires no additional software on the server.

**Disadvantages:**
- Deployment results are not directly associated with GitHub Actions runs.
- Deployment depends on periodic polling.

### Alternative B — Self-Hosted GitHub Actions Runner on Production

Install a self-hosted runner on the application server to execute the existing deployment script through GitHub Actions.

**Advantages:**
- Deployment execution and results are visible in GitHub Actions.
- Requires only outbound HTTPS connections to GitHub.
- Reuses the existing deployment, validation, and rollback mechanisms.

**Disadvantages:**
- Requires installation and maintenance of a runner on the production server.
- Increases the production server's attack surface.
- Requires strict control over which workflows can execute on the deployment server.

### Alternative C — Dedicated Self-Hosted Runner with Restricted SSH

Install a self-hosted runner on the separate DEI server the deployment runner host, which executes deployments on the application server through restricted SSH commands.

**Advantages:**
- Deployment execution and results are visible in GitHub Actions.
- Separates workflow execution from the production environment.
- Reuses the existing deployment, validation, and rollback mechanisms.
- Restricts production access to predefined deployment operations.
- Requires no inbound connection from GitHub to the DEI network.

**Disadvantages:**
- Requires installation and maintenance of a runner on the deployment runner host.
- Introduces a dependency on SSH connectivity between the deployment runner host and the application server.
- Requires secure management of deployment credentials.

## 4. Decision

The team adopts a **dedicated self-hosted GitHub Actions runner on the deployment runner host, using restricted SSH to execute deployments on the application server**.

### Deployment Workflow

The `main` branch remains the integration branch. Versions are explicitly promoted to `release` through Pull Requests, following ADR-0021.

After the required validation succeeds, the CI workflow publishes versioned Docker images to GHCR using the exact release commit SHA.

The deployment workflow verifies that the current `release` commit has a successful CI execution associated with a push to `release`. It then verifies the published images and promotes them to the `release` tags.

A deployment job executes on the self-hosted runner on the deployment runner host. The runner retrieves the currently deployed revision from the application server and invokes the deployment operation through restricted SSH only when a new validated release is available.

The production server executes the existing `deploy.sh` mechanism, which retrieves the published images, deploys them through Docker Compose, validates the application, records the deployed version, and attempts rollback if deployment fails.

The deployment workflow verifies that the selected commit remains the current `release` revision before deployment, preventing outdated releases from being deployed.

Deployment failures must be reported as failed GitHub Actions jobs, including when automatic rollback succeeds.

### Runner Security

The self-hosted runner operates on the deployment runner host under a dedicated non-root account, separately from the production server.

Deployment access to the application server uses a dedicated SSH account with a restricted command interface that permits only connectivity checks, retrieval of the currently deployed revision, and deployment of a specified commit SHA.

Deployment execution is restricted to authorized workflows and trusted release code. Pull Request validation jobs must not execute on the deployment runner.

Runtime secrets remain on the production server, outside the repository and Docker images. SSH credentials are restricted to the deployment runner, and strict SSH host-key verification is enforced.

The production server does not execute arbitrary GitHub Actions workflow code, and the runner requires no inbound connection from GitHub.

### Scheduling

Deployment is triggered through the GitHub Actions CD workflow, independently from the CI workflow that validates and publishes release images.

The CD workflow supports scheduled execution every Sunday at 22:00 UTC and manual execution through `workflow_dispatch`.

Merging changes into `release` triggers CI validation and image publication but does not automatically initiate production deployment.

The deployment workflow uses a concurrency group to prevent overlapping production deployments.

The previous systemd polling timer is no longer required and must remain disabled to avoid competing deployment mechanisms.

## 5. Rationale

The self-hosted runner is now permitted by the organization and provides direct integration between GitHub Actions and deployment on the DEI infrastructure.

Using a dedicated runner on the deployment runner host, rather than installing it on the application server, separates workflow execution from the production environment and reduces the risks associated with executing CI/CD jobs on a production server.

Restricted SSH access ensures that the runner can invoke only predefined deployment operations, without granting general-purpose shell access to production.

Unlike GitHub-hosted runners, the self-hosted runner operates within the DEI network and does not require inbound access from GitHub.

Reusing `deploy.sh` avoids replacing an already established mechanism for installation, health checks, version tracking, and rollback.

Validating the exact release commit before deployment ensures that production updates correspond to successfully tested and explicitly promoted versions.

This approach addresses the main limitation of ADR-0021 while preserving the existing deployment infrastructure and improving production isolation.

## 6. Consequences

### Positive

- Deployment execution and results are visible in GitHub Actions.
- No periodic polling is required.
- The production server does not execute GitHub Actions runner jobs.
- Production access is limited to predefined SSH deployment commands.
- Only validated release revisions are eligible for deployment.
- Existing Docker images, deployment configuration, and rollback procedures are preserved.
- Deployment supports scheduled and manual execution.
- Concurrent production deployments are prevented.
- Failed deployments can be reported directly in the workflow.

### Negative and Risks

- The runner on the deployment runner host must remain available and be maintained.
- Deployment depends on SSH connectivity between the deployment runner host and the application server.
- Compromised deployment credentials or authorized workflows could affect the production environment.
- Deployment must remain within the configured job execution timeout.
- Scheduled GitHub Actions workflows may experience execution delays.
- Rollback does not reverse database changes.

## 7. Architectural Impact

This decision supersedes the deployment triggering mechanism defined in ADR-0021.

ADR-0018 remains the basis for GitHub Actions CI/CD, and ADR-0020 continues to define Docker Compose as the application deployment technology.

The deployment architecture must show GitHub Actions dispatching deployment jobs to the self-hosted runner on the deployment runner host, which communicates with the application server through restricted SSH.

The production server retrieves versioned images from GHCR and executes the existing deployment script.

The `laprizza-deploy.timer` is replaced by GitHub Actions workflow triggers. The deployment script, Docker Compose configuration, release history, and rollback mechanisms remain in use.

## 8. Validation

The implementation must demonstrate that:

- The self-hosted runner successfully connects to GitHub Actions.
- Only authorized release workflows can execute deployments.
- The deployment workflow verifies successful CI validation for the exact release commit.
- Validated Docker images are published to GHCR and promoted for deployment.
- The runner can invoke deployment operations on the application server through restricted SSH.
- A validated release can be deployed through the GitHub Actions workflow.
- The deployment job executes health checks and smoke tests.
- Deployment logs and validation results are retained.
- A failed deployment causes the GitHub Actions job to fail, even if rollback succeeds.
- The previous working version can be restored.
- The deployed commit and its configuration can be identified.
- Runtime secrets are not exposed in workflow logs.
