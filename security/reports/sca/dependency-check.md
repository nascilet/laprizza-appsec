# OWASP Dependency-Check

Dependency-Check 13.1.0, NVD data updated 2026-12-26, run on 2026-12-26 over `backend/` and
`frontend/` (lock files and installed packages, development dependencies included), with
`security/sca/dependency-check-suppressions.xml` and the pipeline's gate (`--failOnCVSS 7`).

| | Before | After |
|---|---|---|
| Dependencies analysed | 9,981 | 10,084 |
| Vulnerable | undici 8.12.3 (14 CVEs), Swagger UI's bundled DOMPurify 3.4.x (5), minimatch (2, RA-01) | **0** |
| Gate (CVSS 7) | failed | passed |

Suppressed, each with its reason and an expiry date in the suppression file:

| Component | Vulnerability |
|---|---|
| `minimatch:10.2.6` | GHSA-c859-jr93-m5j4 |
| `minimatch:10.2.6` | GHSA-g3hv-75wg-m249 |
| `swagger-ui-bundle.js` | CVE-2026-140391 |
| `swagger-ui-bundle.js` | CVE-2026-144292 |
| `swagger-ui-es-bundle.js` | CVE-2026-140391 |
| `swagger-ui-es-bundle.js` | CVE-2026-144292 |

The findings and fixes are SEC-15 in the [findings register](../findings.md). The full HTML,
JSON and XML reports are produced by every run of the pipeline (`report-dependency-check` artifact on GitHub, `security-reports/` in Jenkins)
and imported into DefectDojo; they are not kept in Git (about 40 MB).
