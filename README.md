# LaPrizza AppSec

**An application security assessment and DevSecOps pipeline built on a real, full-stack web application.**

LaPrizza is a restaurant management system: online pizza ordering, a 3D kitchen
viewer, catalogue, stock, suppliers and AI production planning. It was built by a
team of students as the integrative project of the 5th semester of the Informatics
Engineering degree at ISEP (Porto). This repository takes that application as it was
and puts it through what an application security team would do: threat modelling,
secure code review, SAST, SCA, container and IaC scanning, DAST, a manual penetration
test, remediation, a review of the self-hosted infrastructure, a hardened deployment to
Azure, and a pipeline that keeps it secure, with every finding tracked in DefectDojo.

> The application code is the team's work (see [Credits](#credits)). The security work
> in this repository - assessment, fixes, tests, pipeline and documentation - is mine.
> The first commit is the untouched baseline, so `git log` shows each change.

## Results at a glance

| | Before | After |
|---|---|---|
| Dependency advisories (npm audit) | 19 (6 critical, 6 high) | 2 moderate, dev-only (accepted) |
| OWASP Dependency-Check (NVD) | 3 vulnerable packages: undici (14 CVEs) and the DOMPurify inside Swagger UI (5), both unseen by npm audit, and minimatch (RA-01) | 0 of 10,084 dependencies; 6 suppressed, each with its reason |
| Container image CVEs (Trivy) | frontend 3 critical / 75 high on an **end-of-life** OS; backend 1 critical / 39 high | backend **0**, frontend **0**; residuals justified |
| Security headers (CSP, framing, sniffing...) | none | full set; ZAP baseline 0 failures |
| DAST (OWASP ZAP) | - | SPA baseline: 0 failures (65 rules pass); authenticated API scan: 3 real issues found and fixed (SEC-11/12/13) |
| Manual penetration test | - | 22 attack cases, all show the secure behaviour |
| Findings fixed | | 15 (2 critical, 1 high, 4 medium, 8 low) |
| SonarQube | Security E (7 vulnerabilities), Reliability D (21 bugs) | **A** on every rating: 0 vulnerabilities, 0 bugs, hotspots reviewed, 85.9% coverage |
| Regression tests | 1702 back end, 1158 front end | +26 security tests; 1728 back end and 1158 front end passing |

Full register: [security/reports/findings.md](security/reports/findings.md).

## What was found and fixed

| ID | Finding | Severity | OWASP Top 10:2025 |
|----|---------|----------|-------------------|
| SEC-08 | Vulnerable dependencies (mongoose, MongoDB driver, sharp/libvips, vite RCE) | Critical | A03 Supply Chain |
| SEC-09 | Container images with known CVEs; nginx on an end-of-life Alpine; npm in the runtime image | Critical | A03 Supply Chain |
| SEC-07 | Deployment template defaulted to development: session cookie without `Secure` | High | A02 Misconfiguration |
| SEC-01 | No security headers; server and framework versions disclosed | Medium | A02 Misconfiguration |
| SEC-03 | One secret reused for JWT signing, CSRF HMAC and cookie encryption; never checked for strength | Medium | A04 Cryptographic Failures |
| SEC-06 | No rate limit, body limit or timeouts on the only published service | Medium | A06 Insecure Design |
| SEC-10 | CI actions referenced by mutable tags | Medium | A03 Supply Chain |
| SEC-02 | Swagger UI served in production | Low | A02 Misconfiguration |
| SEC-05 | Oversized bodies answered 500 and logged as internal errors | Low | A10 Exceptional Conditions |
| SEC-04 | AES-GCM without a fixed tag length | Low | A04 Cryptographic Failures |
| SEC-11 | Proxy rate-limit page and unknown API routes: HTML without hardening headers | Low | A02 Misconfiguration |
| SEC-12 | NUL byte in searches: 500 and stack traces in the log (7 endpoints) | Low | A10 Exceptional Conditions |
| SEC-13 | Validation errors reflected the submitted value | Low | A05 Injection |
| SEC-14 | Regular expressions with quadratic backtracking (ReDoS) on e-mail and slug checks | Low | A06 Insecure Design |
| SEC-15 | Vulnerable components only the NVD knew about (undici, DOMPurify inside Swagger UI) | Low | A03 Supply Chain |

What was already done well is recorded too - the threat model credits each existing
control (HttpOnly JWT session with server-side revocation, session-bound CSRF tokens,
account lockout, strict input schemas, upload content sniffing, audit log).

## The pipeline

```mermaid
flowchart LR
    PR[Pull request / push / weekly] --> S[Secrets<br/>gitleaks]
    PR --> SAST[SAST<br/>Semgrep, CodeQL,<br/>SonarQube]
    PR --> SCA[SCA<br/>npm audit, Dependency-Check,<br/>dependency review]
    PR --> IAC[IaC<br/>Trivy config, hadolint]
    PR --> IMG[Images<br/>Trivy + CycloneDX SBOM]
    IMG --> DAST[DAST<br/>CSP smoke, ZAP baseline,<br/>authenticated ZAP API scan]
    S & SAST & SCA & IAC & IMG & DAST --> GH[GitHub code scanning<br/>SARIF]
    S & SAST & SCA & IAC & IMG & DAST --> DD[DefectDojo<br/>reimport per tool]
```

[`.github/workflows/security.yml`](.github/workflows/security.yml) - each stage has a gate
that fails the build on high and critical findings that can be fixed, publishes SARIF to
the Security tab, and sends its report to DefectDojo, which keeps one history per tool
(findings that disappear are closed, duplicates merged). The same stages, tools and gates
run in [Jenkins](Jenkinsfile) - checked end to end with a local Jenkins configured as code
([`ci/jenkins`](ci/jenkins/run.sh), one command; [last run](security/reports/ci/README.md)) - and in [GitLab CI](.gitlab-ci.yml),
validated against GitLab's schema and run job by job with `gitlab-ci-local` (its DAST job
needs a shell runner tagged `docker-host`).

| Category | Tools | Where |
|----------|-------|-------|
| Secrets | gitleaks (history, CI and pre-commit) | `ci.yml`, `.pre-commit-config.yaml` |
| SAST | Semgrep (OWASP Top 10, Node, Express, Docker, Nginx, Actions), CodeQL (`security-extended`), SonarQube | `security.yml`, `sonar-project.properties` |
| SCA | npm audit, OWASP Dependency-Check, GitHub dependency review, Dependabot (with cooldown) | `security.yml`, `.github/dependabot.yml` |
| IaC / config | Trivy misconfiguration (Dockerfiles, Compose, workflows, compiled Azure Bicep), hadolint | `.trivyignore.yaml`, `.hadolint.yaml` |
| Containers | Trivy image scan, Syft CycloneDX SBOM | `security.yml` |
| DAST | OWASP ZAP baseline (SPA) and authenticated API scan from the OpenAPI contract; CSP smoke test in Chromium | `security/dast/` |
| Manual testing | 22 scripted pentest cases (Burp-style) | `security/pentest/` |
| Vulnerability management | DefectDojo | `security/defectdojo/` |
| Supply chain | Actions pinned by SHA, `npm ci --ignore-scripts`, pinned base images, deployment by image digest | everywhere |
| Cloud | Azure Container Apps, Key Vault, managed identities, OIDC deployment, immutable backups | `infra/azure/`, `deploy-azure.yml` |

## What the role asks, and where it is

| Requirement | In this repository |
|-------------|--------------------|
| Secure coding, OWASP Top 10, XSS and injection | 14 findings fixed in code, each mapped to the OWASP Top 10:2025 and kept fixed by a test; injection (PT-12/13: NoSQL operators and regular expressions - the database is MongoDB, so there is no SQL) and XSS (CSP, SEC-13, PT-01, PT-22) |
| SAST (SonarQube, Fortify) | SonarQube with a quality gate on new code including coverage: **A** on every rating, issues fixed or reviewed with a reason; Semgrep and CodeQL. Fortify is commercial; these cover the same role |
| SCA (Dependency-Check, WhiteSource) | OWASP Dependency-Check, npm audit, GitHub dependency review, Dependabot, CycloneDX SBOMs. WhiteSource (Mend) is commercial; these cover the same role |
| DAST (ZAP, Burp) | ZAP baseline of the SPA (locally and in production) and authenticated active scan of the API from its OpenAPI contract; 22 manual test cases scripted the way they would be run in Burp (capture, tamper, replay) |
| DefectDojo | Local instance in one command; the pipelines re-import each tool's report into it once a server is configured; accepted risks recorded in it with expiry dates ([state](security/reports/defectdojo/README.md)) |
| CI/CD: Jenkins, GitLab CI/CD, Azure DevOps | GitHub Actions (main), Jenkins and GitLab CI, as above. Azure DevOps Pipelines is not used: the Azure deployment runs from GitHub Actions with OpenID Connect |
| Cloud basics | Azure Container Apps, Key Vault, managed identities, Log Analytics and Blob Storage, all in Bicep and scanned as IaC |
| Git | A baseline commit with the untouched application, then one commit per change |
| Languages | JavaScript/TypeScript (application, tests, pentest), Bash (pipeline and infrastructure scripts), Python (DefectDojo upload) |

## Cloud deployment (Azure)

The course deployed to a self-hosted Linux server. [`infra/azure`](infra/azure/README.md)
runs the same application on **Azure Container Apps**, written entirely as code in Bicep and
scanned in the pipeline like the rest:

- only the entry proxy is published (HTTPS only, HSTS, optional IP allowlist); the SPA, back
  end and planning service are internal apps with encrypted traffic between them;
- every secret is generated once into **Key Vault** and read by **managed identities** - three
  of them, each limited to its job; none in images, Git, logs or command lines;
- the database is **MongoDB Atlas** on Azure, with least-privilege users (the application can
  read and write its database, the backup job only read it) and an access list;
- images come from a private registry **pinned by digest**, after a Trivy gate;
- GitHub Actions deploys with **OpenID Connect** - there is no cloud credential to leak;
- daily encrypted database backups go to Blob Storage in another region, which refuses account keys and keeps
  each copy **immutable** (WORM) for 7 days; a log alert tells the owners when one fails;
- logs in Log Analytics, a monthly budget with alerts, everything removable with one script.

Each control of the self-hosted stories is mapped to its Azure counterpart, and each trade-off
of the free tiers is written down (RA-06 and RA-07). Before every rollout the images run locally
as Container Apps runs them ([`smoke-local.sh`](infra/azure/smoke-local.sh)); in production the
penetration test passed 22/22 and the ZAP baseline found nothing above INFO
([results](infra/azure/README.md#verified-in-production-2026-12-25)).

## Infrastructure review

The infrastructure of the course (network allowlist, firewall, key-only SSH with MFA,
zero-downtime deployment, replicated SPA, encrypted local, off-site and cloud backups, alerts,
restore tests, SMB share) was reviewed line by line: [infrastructure review](docs/security/infrastructure-review.md).
Four issues fixed (an allowlist that accepted `0.0.0.0/0`, SSH forwarding, a floating database
image, weaker key derivation for cloud backups), three fixed on Azure and left as
recommendations for whoever runs the server, and the institution's internal host names and
addresses removed.

## Run it yourself

Requirements: Docker, Node.js 22+, Python 3.

```bash
# The application, isolated, with random secrets (http://127.0.0.1:8080)
(cd backend && npm ci)
security/dast/stack.sh up

# Manual penetration test (22 cases) -> security/reports/pentest-results.md
node security/pentest/pentest.mjs

# DAST
node security/dast/csp-smoke.mjs "$PWD/frontend" "$PWD/infra/.env"
security/dast/zap-baseline.sh
security/dast/zap-api-scan.sh          # authenticated active scan: changes data

# Vulnerability management
security/defectdojo/dojo.sh up         # http://localhost:8081
python3 security/defectdojo/upload_reports.py --url http://localhost:8081 \
  --token "$(security/defectdojo/dojo.sh token)" --reports security/reports

security/dast/stack.sh down
```

## Documents

| Document | Content |
|----------|---------|
| [Threat model](docs/security/threat-model.md) | Assets, data flow and trust boundaries, STRIDE per element with existing and added controls, and the threats the Azure deployment adds |
| [Findings register](security/reports/findings.md) | Each finding: evidence, impact, fix, verification |
| [DefectDojo](security/reports/defectdojo/README.md) | The findings of the pipeline in DefectDojo: none critical or high, accepted risks with expiry dates |
| [Pipeline runs](security/reports/ci/README.md) | The Jenkins pipeline run end to end, stage by stage |
| [SonarQube results](security/reports/sonarqube/README.md) | Dashboard and the ratings before and after the fixes |
| [Dependency-Check results](security/reports/sca/dependency-check.md) | What the NVD scan found that npm audit did not, and each suppression |
| [Pentest methodology](docs/security/pentest-methodology.md) / [results](security/reports/pentest-results.md) / [on Azure](security/reports/pentest-results-azure.md) | OWASP WSTG-based cases and the evidence of the last runs, local and in production |
| [Infrastructure review](docs/security/infrastructure-review.md) | The self-hosted SYS stories: findings INF-01..08 and what is well implemented |
| [Azure deployment](infra/azure/README.md) | Architecture, self-hosted to Azure control mapping, security decisions and trade-offs |
| [Risk acceptance](security/reports/risk-acceptance.md) | What is not fixed, why, compensating controls and review dates |
| [Security policy](SECURITY.md) | How to report a vulnerability |
| [Architecture](docs/architecture/SAD.md) | The application's architecture and 37 ADRs (team documentation) |

## Application overview

| Component | Stack |
|-----------|-------|
| `backend/` | Node.js, Express 5, MongoDB (Mongoose), JWT sessions in HttpOnly cookies, Google OpenID Connect |
| `frontend/` | Angular SPA, three.js 3D kitchen viewer |
| `planning-service/` | SWI-Prolog production planning service |
| `infra/` | Docker Compose and Nginx entry proxy; `self-hosted/` (allowlist, firewall, SSH, deployment, backups, share) and `azure/` (Bicep, Container Apps) |

## Credits

LaPrizza was developed by team 3DB-02 (ISEP, LEI, 2026/2027). The security assessment,
fixes and pipeline of this repository are by Leticia Nascimento.
