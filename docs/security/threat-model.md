# Threat model - LaPrizza

Method: data-flow diagram, trust boundaries, then STRIDE per element. Each threat
names the control that exists, where it is enforced and how it is verified; gaps
became findings (`security/reports/findings.md`) or accepted risks
(`security/reports/risk-acceptance.md`).

## 1. System and assets

LaPrizza runs a restaurant: customers order pizzas online, staff prepare them in a
kitchen shown in 3D, managers run the catalogue, stock, suppliers and production
planning, and administrators manage accounts.

| Asset | Why it matters |
|-------|----------------|
| Customer personal data (name, email, phone, addresses, order history) | GDPR personal data; the main confidentiality target |
| Credentials and sessions (bcrypt hashes, session JWT, CSRF and OAuth state) | Account takeover gives the victim's role |
| Roles and permissions (Customer, Staff, Manager, Administrator) | Escalation exposes every other asset |
| Orders, stock, recipes, prices, plans | Integrity: wrong data stops the kitchen or costs money |
| Security event log (audit trail) | Detection and accountability; must not be forged or lost |
| Secrets (`JWT_SECRET`, service tokens, SMTP, Google OAuth) | Master keys of the whole system |

## 2. Data flow and trust boundaries

```mermaid
flowchart LR
    subgraph Internet["Untrusted: Internet"]
        U[Browser - SPA]
        G[Google OpenID Connect]
    end
    subgraph Edge["Boundary 1: entry proxy (only published service)"]
        P[Nginx proxy<br/>allowlist, rate limit,<br/>security headers]
    end
    subgraph Internal["Boundary 2: Docker network (not published)"]
        F[SPA replicas x2<br/>static files]
        B[Back end API<br/>Node.js / Express]
        PL[Planning service<br/>SWI-Prolog]
        M[(MongoDB<br/>replica set)]
        S[(Shared files<br/>volume)]
    end
    E[SMTP server]

    U -- HTTPS: pages --> P
    U -- HTTPS: /api + session cookie + CSRF token --> P
    P --> F
    P -- /api --> B
    B -- queries --> M
    B -- uploads --> S
    B -- bearer token A --> PL
    PL -- bearer token B --> B
    B -- OIDC code + PKCE --> G
    U -. redirect .-> G
    B -- reset / invitation links --> E
```

Trust boundaries crossed by attacker-controlled data:

1. **Internet to proxy**: every request. Only the proxy is published; the network allowlist (SYS02) limits who reaches it at all.
2. **Proxy to back end**: request bodies, query strings, headers, cookies, uploaded files.
3. **Back end to MongoDB**: any value that reaches a query.
4. **Back end to planning service and back**: service-to-service calls, one token per direction.
5. **Google to back end**: the OIDC callback (code, state, ID token).

## 3. STRIDE analysis

Status: **E** existing control of the application, **A** added in this repository (finding id), **R** accepted residual risk.

### Spoofing

| # | Threat | Control | Status | Verified by |
|---|--------|---------|--------|-------------|
| S1 | Forged session token (alg `none`, weak or guessed secret) | HS256 pinned in `jwt.verify`; production refuses a secret under 32 bytes or the example value | E + A (SEC-03) | PT-02, PT-03, `ApplicationSecurityHardening.test.js` |
| S2 | Password guessing | 5 failures in 15 min lock the account for 15 min; proxy rate limit | E + A (SEC-06) | PT-07, PT-20 |
| S3 | Session theft through XSS | Cookie `HttpOnly`; strict CSP (`script-src 'self'`); no `innerHTML`/`bypassSecurityTrust` in the SPA | E + A (SEC-01) | PT-01, CSP smoke test, Semgrep |
| S4 | Stolen token reused after logout | `jti` revoked server-side on logout | E | PT-04 |
| S5 | OAuth login CSRF / code injection | State, nonce and PKCE kept in an AES-GCM sealed, single-use cookie | E + A (SEC-03, SEC-04) | unit tests of the flow cookie |
| S6 | Service impersonation between back end and planning | One bearer token per direction; planning service not published | E | `infra` tests |

### Tampering

| # | Threat | Control | Status | Verified by |
|---|--------|---------|--------|-------------|
| T1 | NoSQL operator injection (`{"$ne": null}`) | Joi/AJV schemas with `unknown(false)`; filters cast to strings; Mongoose | E | PT-12, ZAP 40033 |
| T2 | Regex injection / ReDoS in searches and checks | User input escaped before `$regex`; the application's own e-mail and slug expressions replaced by linear-time checks | E + A (SEC-14) | PT-13, `LinearTimeText.test.js`, SonarQube |
| T3 | Mass assignment (roles in registration) | Strict schemas reject unknown fields | E | PT-14 |
| T4 | Cross-site request forgery | Session-bound HMAC CSRF token on every state change; `SameSite=Lax` | E + A (SEC-03: own key) | PT-11 |
| T5 | Malicious upload (polyglot, zip bomb, macro document) | Content sniffing, size limits, zip entry/size limits, encrypted archives refused | E | PT-16 |
| T6 | Tampered OAuth flow cookie | AES-256-GCM with full 128-bit tag | E + A (SEC-04) | unit tests |
| T7 | Compromised dependency or build tool | Lock files, `npm ci --ignore-scripts`, SCA gates, Dependabot, SHA-pinned actions | A (SEC-08, SEC-09, SEC-10) | npm audit, Trivy, Dependency-Check |

### Repudiation

| # | Threat | Control | Status | Verified by |
|---|--------|---------|--------|-------------|
| R1 | A user denies a change or a login | Security event log with actor, target, outcome and correlation id for logins, denials and changes | E | back-end tests (AA09) |
| R2 | Logs leak personal data | Proxy access log without query string, referer or user | E | proxy configuration (GDP01) |

### Information disclosure

| # | Threat | Control | Status | Verified by |
|---|--------|---------|--------|-------------|
| I1 | Account enumeration | Same answer for unknown account and wrong password, and in password recovery | E | PT-05, PT-06 |
| I2 | Stack traces and internals in errors | Single error handler; 500s are generic; body-parser errors keep their 4xx; NUL bytes refused before any query; validation errors never echo values | E + A (SEC-05, SEC-12, SEC-13) | PT-17, PT-21, PT-22 |
| I3 | API map exposed (Swagger UI) | Not served in production unless enabled on purpose | A (SEC-02) | PT-18 |
| I4 | Version and framework fingerprinting | `server_tokens off`; `X-Powered-By` removed | A (SEC-01) | PT-19, ZAP 10036/10037 |
| I5 | Session cookie over plain HTTP | `Secure` in production, and production is the default | A (SEC-07) | PT-01 |
| I6 | Clickjacking, MIME sniffing, referrer leaks | CSP `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy` | A (SEC-01) | ZAP baseline |
| I7 | Secrets committed to Git | gitleaks on the full history in CI; reviewed allowlist | E | CI `secrets` job |

### Denial of service

| # | Threat | Control | Status | Verified by |
|---|--------|---------|--------|-------------|
| D1 | Request flooding | Per-IP rate limit at the proxy; per-IP limits on ordering | E + A (SEC-06) | PT-20 |
| D2 | Large or slow bodies | 100 kB JSON limit; 12 MB proxy body limit; client timeouts | A (SEC-05, SEC-06) | PT-17 |
| D3 | Zip bomb in Office uploads | Entry count and uncompressed size limits | E | upload tests |
| D4 | Known DoS CVEs in libraries (body-parser, qs, semver, parse5) | Dependencies upgraded; weekly SCA | A (SEC-08) | npm audit |

### Elevation of privilege

| # | Threat | Control | Status | Verified by |
|---|--------|---------|--------|-------------|
| E1 | Customer reaches management functions | Role and permission guards on every route (permission matrix tested) | E | PT-08, PT-09 |
| E2 | Self-assigned roles | Role management restricted to Administrators | E | PT-09 |
| E3 | Container escape or host access | Non-root users in every image; no package managers at run time; read-only application files | E + A (SEC-08, SEC-09) | Trivy, hadolint |
| E4 | Vulnerable OS packages in images | Supported, pinned base images; `apk upgrade`/`apt-get upgrade` at build; weekly image scan | A (SEC-09) | Trivy image |

## 4. Out of scope and assumptions

- TLS termination happens in front of the entry proxy (institutional reverse proxy on the server, the Container Apps ingress on Azure); the stack itself serves HTTP inside the allowlisted network or the environment.
- The host, Docker daemon and MongoDB authentication are managed by the infrastructure team.
- Google's identity platform and the SMTP provider are trusted third parties.

## 5. Azure deployment

The same application on Azure Container Apps (`infra/azure`) keeps sections 1 to 3 - the
code and the entry proxy are the same images - and adds cloud elements with their own
threats. Architecture and decisions: `infra/azure/README.md`.

New trust boundaries:

6. **GitHub Actions to Azure**: the deployment pipeline acts in the subscription.
7. **Container Apps environment to Key Vault, registry and storage**: workloads read secrets, pull images and write backups.
8. **Azure to MongoDB Atlas**: the database is a service outside the subscription, reached over the Internet.
9. **Operators to the Azure control plane**: whoever can change the resources can change everything.

| # | Threat (STRIDE) | Control | Status | Verified by |
|---|-----------------|---------|--------|-------------|
| C1 | **S** Leaked deployment credential used from outside the pipeline | No credential exists: OpenID Connect with a federated identity whose subject is this repository's `azure` environment only (`repo:<owner>/<repo>:environment:azure`) | A | `main.bicep` (`githubFederation`), `deploy-azure.yml` |
| C2 | **E** Compromised pipeline takes over the subscription | The `github` identity may push images and update the five apps, nothing else: it cannot read secrets, the database or the backups | A | role assignments in `main.bicep` |
| C3 | **T** Tampered or replaced image deployed | Private registry; images built and Trivy-gated in the same job and deployed **by digest**, so a re-tagged image is never picked up | A (INF-06) | `deploy-azure.yml`, Trivy |
| C4 | **I** Secrets exposed in images, templates, logs or command lines | Generated once into Key Vault (RBAC, soft delete, purge protection) and read at run time by managed identities; never Bicep outputs, Git or arguments | A | `deploy.sh`, gitleaks |
| C5 | **E** One compromised workload reaches the others' data | Three managed identities, each limited to its job (`apps`, `backup`, `github`); internal ingress for the SPA, back end and planning service; encrypted peer traffic | A | `main.bicep`, pentest on Azure |
| C6 | **I** Database reached from the Internet | Atlas: TLS, SCRAM users with least privilege (`readWrite` for the application, `read` for backups, one database), access list limited to the region's egress addresses | A + R (shared egress pool) | `atlas.sh`, outside access refused |
| C7 | **T / D** Ransomware or a compromised job deletes the backups | Storage in another region, no shared keys, writes by managed identity only, **immutable** (WORM) for 7 days, 30-day lifecycle | A | backup run and outside access test (403) |
| C8 | **R** A failed or missing backup goes unnoticed | Log alert (failure, or no success in 26 h) to the owners; the alert rule queries with its own identity limited to Log Analytics Reader | A | `main.bicep` (`backupFailed`) |
| C9 | **D** Cost exhaustion (denial of wallet) | Budget alerts at 80 % actual and 100 % forecast; Log Analytics daily cap; scale limits per app | A | `main.bicep` |
| C10 | **S / E** Control-plane takeover | Entra ID with MFA; every change in the Activity Log; no SSH or server to log in to | E (platform) | - |
| C11 | **I** Key Vault and storage endpoints are public | RBAC data plane and no keys; private endpoints need a virtual network and cost | R (RA-06, RA-07) | SonarQube `S6329` reviewed |
| C12 | **S** Client address spoofed to bypass rate limits and lockout | The entry proxy replaces `X-Forwarded-For` with the address the external ingress reports; `TRUST_PROXY=2` counts both hops | A | `smoke-local.sh`, verified in production |

