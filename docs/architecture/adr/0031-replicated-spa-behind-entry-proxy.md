# ADR-0031: Replicated SPA Behind an Nginx Entry Proxy

**Status:** Accepted

**Decision Scope:** Deployment and Availability

**Amends:** ADR-0017, ADR-0021 · **Related:** ADR-0020

## 1. Context and Problem

SYS12 requires "at least two SPA-serving instances behind a health-aware reverse proxy or equivalent balancing mechanism", a demonstration of distribution and of node failure and recovery, and that "routing, authentication callbacks and API configuration remain valid".

Until Sprint 3, one Nginx container (ADR-0017) served the SPA, forwarded `/api` to the backend, applied the network allowlist of SYS02 and wrote the privacy access log of GDP01. It was the only published port, and a failure of that container made the interface unavailable.

Deployment (SYS01, ADR-0021) pulls the images built by CI for each commit and extracts a deployment bundle that carried only `docker-compose.yml`. Every release recreated the containers whose image changed, which also interrupted the interface for a few seconds.

## 2. Decision Drivers

- Keep the interface available when one serving node fails, without failed user requests.
- Keep it available during deployments as well, since a single published entry point that is recreated on every release defeats the replicas.
- Keep one public entry point, so the allowlist (SYS02, SYS03), the access log (GDP01), the public URL and the OIDC callback URL do not change.
- Keep the configuration versioned with the release and testable in CI.

## 3. Considered Alternatives

### Alternative A — HAProxy in Front of Two Nginx Replicas

**Advantages:**
- Active health checks and a statistics page.

**Disadvantages:**
- A new technology for the team.
- The allowlist of SYS02 and its administration script (SYS03) are written for Nginx and would have to be rewritten.

### Alternative B — Nginx Entry Proxy in Front of Two Nginx Replicas

**Advantages:**
- The same technology as the replicas; the allowlist, the log format and the SYS03 script keep their format.
- Passive health checks with a retry on another replica hide the failure from the user.

**Disadvantages:**
- Open-source Nginx has only passive health checks: a failed replica is detected by the first request that reaches it.

### Alternative C — Two Replicas Without a Dedicated Proxy

Publishing both replicas, or relying only on Docker DNS round robin, is not health-aware: clients would keep reaching a failed replica.

## 4. Decision

The team adopts **Alternative B**.

- The `frontend` service runs in **two replicas** (`deploy.replicas: 2`). They serve only the static SPA files, with the fallback to `index.html`, and publish no port.
- A `proxy` service is the only published service. It runs a **fixed Nginx image** (`nginxinc/nginx-unprivileged:1.27.5-alpine`) with the configuration of the release (`infra/proxy/nginx`, carried in the deployment bundle) and holds the allowlist, the privacy access log, the `/api` forwarding and the balancing of `/`. A release does not recreate it.
- Failures are handled by **passive health checks**: a replica that fails a request is left out for 10 s, and the request is retried on another replica (connection timeout 0.5 s, response timeout 3 s, also for 500/502/503/504 answers).
- The replica addresses are read when Nginx starts or reloads. The proxy container reloads Nginx when the addresses of `frontend` change (checked every 5 s). A timed DNS refresh inside Nginx was rejected because it dropped the retry of a request that was still connecting to a replica that had just stopped.
- **Self-healing:** the health check of each replica and of the proxy stops its own container after three failed checks in a row, and the restart policy starts it again, since Docker alone does not restart an unhealthy container.
- **Deployments without interruption of the SPA:** `deploy.sh` starts the new replicas next to the running ones, waits only for the new ones, reloads the proxy, stops the old replicas and reloads the proxy again. New replicas that never become healthy are removed and the release fails while the running ones keep serving.
- The backend keeps `TRUST_PROXY=1`: the proxy is still the only hop before it. No sticky sessions are needed: the replicas serve the same static files, and the session lives in the backend cookies.

## 5. Rationale

The proxy keeps everything that was already validated at the entry point (allowlist, log, `/api`) and adds balancing. Taking it out of the release images is what makes the replicas useful during deployments: the proxy is reloaded, never recreated, so the published port never closes.

## 6. Consequences

### Positive

- The interface survives the failure, stop, hang or restart of one replica without failed requests; the request that meets the failed replica is delayed by 0.5 s (stopped) or 3 s (hung).
- A release replaces the SPA without failed requests to the SPA, and a release whose replicas are not healthy is rolled back while users keep being served.
- The public URL, the OIDC callback and the allowlist are unchanged.

### Negative and Risks

- The proxy is now the single point of failure of the interface; it restarts itself if it stops answering.
- The backend is not replicated: `/api` is unavailable for a few seconds in every deployment while it is recreated.
- Everything runs on the application server: a failure of the server, of Docker, of the backend, of MongoDB, of the planning service or of the identity provider is not covered by SPA replication.
- The proxy image is pinned; upgrading it is a deliberate change of the Compose file.

## 7. Architectural Impact

`infra/docker-compose.yml`, `infra/proxy/nginx`, `infra/Dockerfile` (deployment bundle), `infra/self-hosted/deploy/deploy.sh`, `frontend/Dockerfile`, `frontend/nginx.conf`, the container and configuration used by `infra/self-hosted/network/apply_allowlist.sh` (SYS03), and the Physical View.

## 8. Validation

`infra/proxy/test_spa_failover.sh` (run in CI): distribution, SPA routes, `/api` and the authentication callback through the proxy, stopped, hung, killed and recreated replicas, self-healing, both replicas down, and the replacement of the replicas under load. `infra/self-hosted/deploy/test_deploy.sh`: `deploy.sh` with the real Compose file and images, from the version without the proxy to a release under load and a failed release with its rollback. `infra/self-hosted/network/test_network_access.sh` validates the allowlist and the SYS03 script on the proxy.
