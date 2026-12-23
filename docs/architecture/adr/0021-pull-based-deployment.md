# ADR-0021: Pull-Based Deployment on the DEI Server

**Status:** Superseded by ADR-0022

**Decision Scope:** Deployment Mechanism, Deployment Scheduling, and Rollback

## 1. Context and Problem

ADR-0018 adopts GitHub Actions to validate the application and publish versioned Docker images, and ADR-0020 adopts Docker Compose to run the application on the DEI server the application server.

The deployment step must run inside the restricted DEI network. ADR-0018 preferred SSH-based deployment from GitHub-hosted runners or, if the server was not reachable, a self-hosted runner on the server.

Neither option is available:

- GitHub-hosted runners run on the public internet and cannot reach the private DEI network.
- Self-hosted runners are disabled by the organization administrator ("Self-hosted runners were disabled by your organization admin").

The server can, however, open outbound HTTPS connections to GitHub and to the GitHub Container Registry (GHCR).

The team must define how validated versions reach the server while preserving automatic deployment, validation, identifiable versions, configurable scheduling, and rollback (SYS01).

## 2. Decision Drivers

- Deploy only versions that passed the validation workflow.
- Deploy a version only after an explicit team decision, since the integration branch changes frequently.
- Operate within the DEI network restrictions and organization policies.
- Require only outbound connections from the server.
- Avoid storing personal DEI or GitHub credentials in CI/CD systems.
- Keep deployments identifiable by commit and reproducible, including their configuration.
- Report failed deployments as failed and recover the previous version.
- Allow the deployment schedule to be configured.
- Keep the mechanism simple to operate by the team.

## 3. Considered Alternatives

### Alternative A — Self-Hosted GitHub Actions Runner on the Server

A runner installed on the application server executes a deployment job after the images are published.

**Advantages:**
- Deployment results appear in the same GitHub workflow run.
- Only outbound HTTPS connections are required.

**Disadvantages:**
- Not possible: self-hosted runners are disabled by the organization.

### Alternative B — GitHub-Hosted Runners Connected to the DEI VPN

A workflow job connects to the DEI VPN and deploys through SSH.

**Advantages:**
- No software is needed on the server besides SSH.

**Disadvantages:**
- Requires personal DEI credentials stored as CI secrets, used by an automated system.
- Likely contrary to institutional rules for VPN access.
- Exposes SSH access to the server from CI infrastructure.

### Alternative C — Pull-Based Deployment from the Server

The server periodically checks the registry for the latest validated version and deploys it.

**Advantages:**
- Uses only outbound HTTPS connections.
- No inbound access and no personal credentials in CI.
- The schedule is configured on the server with standard Linux tools.
- Validation in CI and validation on the server remain separated and explicit.

**Disadvantages:**
- Deployment results are recorded on the server instead of in the GitHub workflow run.
- Deployment happens within the polling interval, not immediately after publication.
- The server needs a read-only registry token, which must be renewed when it expires.

## 4. Decision

The team adopts a **pull-based deployment** executed on the application server.

### Release Branch

`main` remains the integration branch, where Pull Requests are merged and validated. Because `main` changes frequently and passing CI does not guarantee that a version works with existing data and configuration, versions are deployed only after an explicit decision: a Pull Request from `main` to the `release` branch. Any team member may open and merge it, after checking the version on `main`.

The `release` branch only receives changes through Pull Requests from `main`, whose changes were already validated in their own Pull Requests. The Pull Request to `release` does not run the validation again: the push to `release` runs it on the exact commit that will be published, and the images are only built if it succeeds. This avoids validating the same code twice in each promotion.

### Validated Release

When the `release` branch is updated, the CI workflow validates the commit and publishes the backend, frontend, and deployment bundle images. Only after all of them are published, it moves the `release` tag of each image to that commit. The `release` tag therefore always identifies the latest released and validated version.

The **deployment bundle** image (`laprizza-3db02-infra:<commit>`) contains the Docker Compose file of that commit, so that each version is deployed and rolled back with its own configuration.

### Deployment Script

`infra/self-hosted/deploy/deploy.sh` runs as the unprivileged `deploy` user and:

1. Reads the commit of the latest release from the label `org.opencontainers.image.revision` of the image tagged `release` (configurable with `RELEASE_TAG` in `deploy.conf`).
2. If it differs from the running version, retrieves the deployment bundle and the application images of that commit.
3. Starts the version with `docker compose up --wait`, which waits for the container health checks.
4. Executes smoke tests through the Nginx entry point.
5. Records the result in `/opt/laprizza/releases.log` and the running version in `current_version`.
6. If any step fails, records the failure, keeps the container logs in `releases/<commit>/failure.log`, and restores the previous version.
7. Does not retry a failed version automatically; it can be deployed again explicitly.
8. If the running version is already the latest, validates it again with the smoke tests.

A specific version can be deployed manually, which is also the rollback procedure: `deploy.sh <commit>`.

### Scheduling

The script is started by the systemd timer `laprizza-deploy.timer` (every 5 minutes by default). The schedule is configured with `systemctl edit laprizza-deploy.timer`.

### Credentials

- Image publication uses the temporary workflow token (ADR-0018).
- The server authenticates to GHCR with a token restricted to `read:packages`, stored only in the `deploy` user configuration with restricted permissions.
- Runtime secrets remain in `/opt/laprizza/.env` (permissions `600`), outside the repository and the images.

## 5. Rationale

The main reason for this decision is that **it is the only option compatible with the organization policy and the DEI network restrictions that does not depend on personal credentials**.

Alternative A was the preferred option of ADR-0018, but it is disabled by the organization. Alternative B would place personal DEI credentials in CI and open SSH access from external infrastructure, which is not acceptable for an institutional server.

The pull-based approach keeps the main guarantee of ADR-0018: only images produced by a successful validation are deployed, because the `main` tags are moved only after validation and publication succeed. The server adds a second validation layer (health checks and smoke tests) and recovers the previous version automatically.

The same model is used by established tools such as Watchtower or GitOps agents. A small script was preferred to these tools because it records the deployment history, supports rollback by commit, and is easy to understand and operate by the team.

## 6. Consequences

### Positive

- Automatic deployment of validated versions without inbound access to the server.
- Explicit promotion: changes merged into `main` do not reach the server until they are promoted to `release`.
- No personal credentials in CI.
- Identifiable versions and per-version configuration.
- Automatic recovery from failed deployments.
- Regular validation of the running version.
- Configurable schedule with standard systemd tools.

### Negative and Risks

- Deployment results are not shown in the GitHub workflow run; they must be checked on the server.
- Deployment can be delayed by up to the polling interval.
- A team member must promote `main` to `release`; otherwise the server keeps an older version.
- The read-only registry token expires and must be renewed.
- Users of the `docker` group effectively control the server.
- Changes to mandatory runtime configuration (for example, new environment variables) must be applied on the server before the version that needs them can be deployed.
- Restoring a previous version does not reverse database changes.

## 7. Architectural Impact

The **High-Level Deployment View** must show that the application server retrieves images from GHCR through outbound HTTPS, and that no inbound connection from GitHub to the server exists.

The **CI/CD Architecture** of ADR-0018 is completed by the `release` job, which marks validated releases, and by the deployment bundle image.

The deployment files are maintained in `infra/` (ADR-0019): `docker-compose.yml`, `Dockerfile` (deployment bundle), and `deploy/` (script, systemd units, and configuration example).

## 8. Validation

The implementation should demonstrate that:

- Only versions promoted to `release` that passed validation are tagged as `release` and deployed.
- A new validated version is deployed automatically within the schedule.
- A failed deployment is reported as failed and the previous version is restored.
- A failed version is not retried automatically.
- A specific previous version can be deployed manually (rollback).
- The deployed version and its configuration can be identified.
- Secrets are not stored in the repository, images, or deployment logs.

**Current validation status:** Validated on the application server (November 2026). The script was tested locally against a local registry (success, unchanged version, failed version with automatic restoration, skipped failed version, manual rollback, invalid version) and in production, where two versions that could not start were reported as `FAILED` and the previous version was restored automatically. The release branch was introduced after these incidents, which were deployed directly from `main`. Evidence: [SYS01](../../user-stories/SYS/SYS01/README.md).
