# Findings register

Every finding of the assessment, from the tool or review that found it to the fix
and the test that keeps it fixed. Severity uses the CVSS 4.0 qualitative scale,
adjusted to this deployment (only the entry proxy is published, behind a network
allowlist). OWASP references are to the Top 10:2025.

Commits: the baseline (`chore: import LaPrizza application baseline`) is the code
as it was; every fix is a later commit, so `git diff <baseline>..` shows all of them.

## Summary

| ID | Finding | Severity | OWASP 2025 | CWE | Found by | Status |
|----|---------|----------|------------|-----|----------|--------|
| SEC-08 | Vulnerable dependencies: 19 advisories, 6 critical (mongoose, MongoDB driver, sharp/libvips, vite) | Critical | A03 Software Supply Chain Failures | CWE-1395 | npm audit, Trivy | Fixed (2 moderate accepted, RA-01) |
| SEC-09 | Container images with known CVEs: nginx 1.27 on end-of-life Alpine 3.21, npm shipped in the runtime image | Critical | A03 Software Supply Chain Failures | CWE-1104 | Trivy image | Fixed (residual: RA-03; self-hosted proxy image: INF-08) |
| SEC-07 | Insecure default environment: deployments following the example run with `NODE_ENV=development`, so the session cookie has no `Secure` flag | High | A02 Security Misconfiguration | CWE-614 | Code review | Fixed |
| SEC-01 | No security headers (CSP, framing, sniffing, referrer); server version and framework disclosed | Medium | A02 Security Misconfiguration | CWE-693, CWE-200 | Code review, ZAP | Fixed |
| SEC-03 | One secret used for three cryptographic purposes (JWT signing, CSRF HMAC, OAuth cookie encryption) and never checked for strength | Medium | A04 Cryptographic Failures | CWE-323, CWE-521 | Code review | Fixed |
| SEC-06 | No request limits at the edge: no rate limit, body size or slow-client timeouts on the only published service | Medium | A06 Insecure Design | CWE-770 | Code review, pentest | Fixed |
| SEC-10 | GitHub Actions referenced by mutable tags (`@v4`): a moved or compromised tag runs new code with the workflow's token | Medium | A03 Software Supply Chain Failures | CWE-829 | Semgrep | Fixed |
| SEC-02 | Interactive API documentation (Swagger UI) served in production | Low | A02 Security Misconfiguration | CWE-200 | Code review | Fixed |
| SEC-05 | Oversized or badly encoded request bodies answered 500 and logged as internal errors | Low | A10 Mishandling of Exceptional Conditions | CWE-755 | Regression test written for SEC-01 | Fixed |
| SEC-04 | AES-GCM decryption without a fixed authentication tag length | Low | A04 Cryptographic Failures | CWE-310 | Semgrep | Fixed |
| SEC-11 | Answers generated outside the API handlers (proxy rate-limit page, unknown API routes) are HTML without the hardening headers | Low | A02 Security Misconfiguration | CWE-693 | ZAP API scan | Fixed |
| SEC-12 | A NUL byte in a search parameter reaches MongoDB's regular expression: 500 and a full stack trace in the log, on 7 search endpoints | Low | A10 Mishandling of Exceptional Conditions | CWE-158, CWE-755 | ZAP API scan | Fixed |
| SEC-13 | Validation errors reflect the rejected value (`"id" with value "<script>..."`) | Low | A05 Injection | CWE-79 (not exploitable: JSON, `nosniff`, CSP `default-src 'none'`) | ZAP API scan | Fixed |
| SEC-14 | Regular expressions with quadratic backtracking on e-mail checks and slug/URL trimming: 50,000 characters held the event loop for seconds | Low | A06 Insecure Design | CWE-1333 (not reachable through the API: Joi caps e-mails at 254 characters and slugs collapse runs first) | SonarQube | Fixed |
| SEC-15 | Vulnerable components that npm audit did not report: undici 8.12.3 (14 CVEs, up to 7.5) through jsdom, and DOMPurify bundled inside Swagger UI (5 CVEs, one critical by score) | Low | A03 Software Supply Chain Failures | CWE-1395 (test-only, and Swagger UI not served in production) | OWASP Dependency-Check | Fixed (2 not affected, suppressed with reasons) |

Not vulnerabilities, recorded so they are not re-reported: ZAP API scan "SQL Injection"
(139) and "Path Traversal" (2) of the first run - every instance was a 429 page of the
proxy's rate limit, which ZAP's response comparison reads as a changed or identical
result; the data store is MongoDB and the parameters are database filters, never paths
(re-run within the rate limit: none). ZAP "Spring4Shell" (Java only; the back end is
Node.js). ZAP "Path Traversal" on `POST /api/product-categories` (low confidence) in the
second run: ZAP sent the URL's last segment as the category `name` and the API stored a
category with that name; no file is read. Also: 19 gitleaks hits (example
placeholders and test fixtures, already allowed by the team's `.gitleaks.toml`);
Semgrep `request-host-used` on the proxy (links in emails are built from the configured
`FRONTEND_URL`, never from the `Host` header); Semgrep `unsafe-add-mask-workflow-command`
in `ci.yml` (it masks values the job itself generates at random, which is the intended
use, not attacker input).

SonarQube, reviewed and not fixed in code: Key Vault reachable from the internet
(`S6329`, accepted risk RA-06); storage accounts "without a managed identity" (`S6378`,
a storage account authenticates its callers and has none to use; shared keys are off and
access is Entra ID only); documentation IP addresses in the allowlist tests (`S1313`);
the 10 MB upload limit of shared resources (`S5693`, the documented limit, managers
only); a focusable chart bar on the dashboard (`S6845`, deliberate, so keyboard users can
read its tooltip). Each is listed with its reason in `sonar-project.properties`. The same scan led to
real fixes beyond SEC-14: the backup alert rule now queries the logs with its own
identity limited to Log Analytics Reader (`S6378`); the order-draft key falls back to
`crypto.getRandomValues` instead of `Math.random` (`S2245`); the unused deployment bundle
image runs as an unprivileged user (`S6471`); and 23 reliability issues were corrected
(sorts with an explicit comparator, a misplaced `'use strict'`, floating promises,
`reduce` without an initial value, functions passed straight to `map`/`every`, an
`autocomplete` token that is only valid on multi-line fields, a 3D model loaded from a
constructor). Result: SonarQube **A** for security, reliability and maintainability,
0 vulnerabilities, all hotspots reviewed, 85.9 % unit-test coverage
(`security/reports/sonarqube/`).

## Details

### SEC-08 - Vulnerable dependencies (Critical)

**Evidence.** `npm audit` on the baseline: back end 12 advisories (4 critical, 4 high,
4 moderate), front end 7 (2 critical, 2 high, 3 moderate). Among them: Mongoose not
applying `sanitizeFilter` at connection level (critical); the MongoDB driver (critical);
libvips/libheif/librsvg inside `sharp` (image uploads parse untrusted files); `vite`'s
development server allowing remote code execution (critical, build tool); body-parser,
qs, semver and parse5 denial of service.

**Fix.** Upgrades within the lock files, including the breaking `sharp` 0.35 and
`mongodb-memory-server` 12; back end installed with `--ignore-scripts` so a
dependency's install script cannot run during the image build.

**Verification.** `npm audit`: front end 0, back end 2 moderate (RA-01). Back end 1702
tests and front end 1158 tests pass after the upgrade. Gate: `npm audit --audit-level=high`
in the pipeline; Dependabot weekly.

### SEC-09 - Container images with known CVEs (Critical)

**Evidence (Trivy, baseline images).**

| Image | Base | Critical | High | Fixable |
|-------|------|----------|------|---------|
| frontend | nginx-unprivileged 1.27 / Alpine 3.21 (**end of life**) | 3 | 75 | all |
| backend | node:22-alpine, with npm, corepack and yarn | 1 | 39 | 65 of 66 |
| planning-service | swipl 10.0.2 / Debian 12 | 3 | 186 | 106 |

**Fix.** Exact, supported base images (nginx 1.31.7, Node 22.24.0 / Alpine 3.25);
packages upgraded at build; back end rebuilt as a multi-stage image whose runtime has
no package managers; explicit non-root `USER` and `HEALTHCHECK` everywhere.

**Verification (Trivy, after).** backend **0** vulnerabilities; frontend **0**;
planning-service 0 fixable (the rest have no Debian fix yet, RA-03); entry proxy
image: rebuilt and clean on Azure; self-hosted, see INF-08. Gate: Trivy `--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`.

### SEC-07 - Insecure default environment (High)

**Evidence.** The session cookie gets `Secure` only when `NODE_ENV=production`
(`SessionManager.js`). Neither the image nor the Compose file set it, and
`infra/.env.example` - the template of the server's `.env` - set
`NODE_ENV=development`. A deployment that follows the template sends the session
cookie over plain HTTP whenever a link or redirect uses `http://`, where it can be
captured on the network.

**Fix.** `ENV NODE_ENV=production` in the back-end image and `production` in the
example, with development as the explicit opt-in for a developer machine.

**Verification.** PT-01 (cookie is `HttpOnly; Secure; SameSite=Lax` on the production-like stack).

### SEC-01 - Missing security headers and version disclosure (Medium)

**Evidence.** No `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`,
`Referrer-Policy` or `Permissions-Policy` on any response; `Server: nginx/1.27.x` and
`X-Powered-By: Express`. Without CSP, any XSS runs freely; without framing protection,
the management pages can be clickjacked.

**Fix.** API: a header middleware with a deny-all CSP (the API never serves HTML),
`nosniff`, `DENY`, `no-referrer`, COOP/CORP and HSTS over HTTPS. SPA (entry proxy): a
strict CSP with `script-src 'self'` and no inline script (critical-CSS inlining turned
off in the build so `index.html` has none), plus COEP/COOP/CORP. `server_tokens off`,
`X-Powered-By` disabled.

**Verification.** Back-end tests (`ApplicationSecurityHardening.test.js`); CSP smoke
test in Chromium (SPA, login and the WebGL kitchen viewer render with no violation);
ZAP baseline rules 10020, 10021, 10036, 10037, 10038, 90004 set to FAIL.

### SEC-03 - Secret reuse across cryptographic purposes (Medium)

**Evidence.** `JWT_SECRET` signed the session JWT, keyed the CSRF HMAC, and - hashed
with SHA-256 - was the AES-256-GCM key of the OAuth flow cookies. A weakness or
oracle in one use exposes the others, and any value was accepted, including the
`replace-with-...` placeholder of the example file.

**Fix.** `JWT_SECRET` is a master secret: it signs the JWT; the CSRF and cookie keys are
derived with HKDF-SHA256 (RFC 5869), one per purpose. Production refuses a secret under
32 bytes or the placeholder, at start-up.

**Verification.** Unit tests of the derivation and the start-up check; PT-03 (JWTs
signed with common and example secrets are rejected); PT-11 (CSRF still enforced).

### SEC-06 - No request limits at the edge (Medium)

**Evidence.** The proxy, the only published service, had no rate limit, no body size
limit beyond nginx's 1 MB default (smaller than the 10 MB uploads it must accept) and
default timeouts; the back end limits only ordering and login.

**Fix.** Per-client rate limit on `/api` (20 r/s, burst 40, answered 429), 12 MB body
limit, 15 s client timeouts.

**Verification.** PT-20 (120 concurrent requests: the excess gets 429); proxy
fail-over and network tests of the team still pass.

### SEC-10 - Mutable action tags in CI (Medium)

**Evidence.** Semgrep `github-actions-mutable-action-tag`: 12 `uses:` by tag. A tag can
be moved; a compromised action then runs with the workflow's `GITHUB_TOKEN`, which in
the release job can push images.

**Fix.** Every action pinned to a full commit SHA, version kept as a comment;
Dependabot updates them.

### SEC-02 - Swagger UI in production (Low)

**Fix.** Served outside production, or in production only with `API_DOCS_ENABLED=true`.
**Verification.** Unit tests; PT-18.

### SEC-05 - Body parser errors answered as 500 (Low)

**Evidence.** Found by the regression test of SEC-01: a 110 kB JSON body returned 500
and its error was logged as an internal failure, which also hides real errors in the
logs and inflates alerting.

**Fix.** Client errors of the body parser keep their status (413, 415).
**Verification.** Unit test; PT-17.

### SEC-04 - AES-GCM tag length not fixed (Low)

**Evidence.** Semgrep `gcm-no-tag-length` on `ExternalAuthenticationCookies.js`. The code
sliced a 16-byte tag, so it was not exploitable as written, but nothing in the cipher
call enforced it.

**Fix.** `authTagLength: 16` on both cipher and decipher. **Verification.** Unit tests
(tampered ciphertext and header-only values rejected).

### SEC-11 - Proxy and fallback answers without hardening (Low)

**Evidence.** ZAP API scan: CSP and Permissions-Policy missing (10038, 10063) and
"Unexpected Content-Type" (100001) on the 429 pages of the proxy's rate limit, which
never reach the back end; unknown API routes answered Express's HTML page, echoing the
requested path.

**Fix.** The proxy answers 429 itself as JSON with `Retry-After` and the API's headers;
the back end answers unknown `/api` routes with a JSON 404. The DAST scanner is throttled
to stay under the rate limit (2 threads, 100 ms delay) so the scan sees the application
and not the throttle, and its policy is tuned to the stack: rules for databases and
platforms LaPrizza does not use (MySQL/Oracle/MSSQL/PostgreSQL time-based SQL injection,
Java, PHP-CGI, ASP.NET, SOAP, CGI, TLS) are disabled and every rule is time-boxed, so
the active scan finishes in under an hour instead of an estimated four.

**Verification.** Unit test (JSON 404 without the path); ZAP API scan re-run.

### SEC-12 - NUL byte in searches answered 500 (Low)

**Evidence.** ZAP API scan (rule 100000): `?name='"%00<script>...` on the catalogue,
products, stock, pizza component types, product categories, supplier scenarios and
suppliers searches answered 500; the back-end log held a `MongoServerError: Regular
expression cannot contain an embedded null byte` with its stack trace each time. The
input was escaped (no injection), but any anonymous client could fill the logs and fire
internal-error alerts at will, hiding real failures.

**Fix.** A middleware refuses a NUL character anywhere in the query, the path or a JSON
body with 400, before any controller runs.

**Verification.** Unit test; pentest PT-21 (three searches with `%00`: 400 each).

### SEC-13 - Validation errors reflect the input (Low)

**Evidence.** ZAP API scan (40012, Cross Site Scripting Reflected, medium confidence):
`POST /api/suppliers` with `id=<scrIpt>alert(1);</scRipt>` answered
`"\"id\" with value \"<scrIpt>alert(1);</scRipt>\" fails to match..."`. Not exploitable
as delivered (JSON with `nosniff` and a deny-all CSP; the SPA renders messages through
Angular's escaping interpolation), but reflecting input is one missing header away from
XSS. The related ZAP 40014 ("persistent XSS weakness in JSON") is the same pattern on
stored names and is not exploitable for the same reasons: names are stored as typed and
escaped where they are shown (Angular interpolation, `escapeHtml` in e-mails; no `innerHTML`
or sanitizer bypass in the SPA). In the pipeline that JSON variant (`40014-2`) is a warning,
split from the rule by `security/dast/zap_hooks.py` (`zap-rules-api.tsv`); a stored XSS in an HTML page (`40014-1`)
still fails the build.

**Fix.** Pattern-rule messages name the field and the rule, never the value.

**Verification.** Unit tests; pentest PT-22.

### SEC-14 - Super-linear regular expressions (Low)

**Evidence.** SonarQube (`javascript:S8786`, regular expressions vulnerable to
super-linear runtime). Measured on Node 24: `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` (e-mail
check in the `User` entity, the customer list, the user model and the three bootstrap
scripts) took 4.9 s on a 50,000-character string with many dots; `/-+$/` and the other
trailing trims of slugs, reference codes and configured URLs took 1.9 s. Each second is a
second the single Node.js event loop serves nobody. Not reachable through the API as it
stands - Joi rejects e-mails over 254 characters and slugs are built after runs of
separators are collapsed - so it is defence in depth for every other caller of the domain.

**Fix.** `domain/shared/text.js`: an e-mail shape whose domain labels cannot contain a dot,
so each character matches one way only (same accepted and rejected addresses), and a
`trimCharacter` that walks the string from both ends instead of a regular expression.

**Verification.** `test/security/LinearTimeText.test.js`: accepted and rejected addresses,
slugs and reference codes unchanged, and each adversarial 50,000-character input under
200 ms (measured: about 1 ms). SonarQube re-scan: 0 vulnerabilities.

### SEC-15 - Vulnerabilities only the NVD knew about (Low)

**Evidence.** OWASP Dependency-Check (NVD data and its retire.js analyzer) on 9,981
dependencies, while `npm audit` reported none: `undici` 8.12.3, installed by `jsdom` for the
front-end unit tests, with 14 CVEs fixed in 8.14.1 (cache poisoning, redirect and proxy
handling, CVSS up to 7.5); and the DOMPurify copy bundled inside `swagger-ui-dist` 5.34.0
(5 sanitizer bypasses, the worst scored critical). The advisories were in the NVD but not yet
in the GitHub advisory database that `npm audit` reads - the reason this pipeline runs both.
Exposure was low: `undici` runs only in the test runner, and Swagger UI renders the project's
own OpenAPI document and is not served in production (SEC-02).

**Fix.** Lock files moved to `undici` 8.14.1 and `swagger-ui-dist` 5.36.0, both inside the
ranges their parents allow. Two DOMPurify CVEs remain in 5.36.0 (the latest release, bundling
DOMPurify 3.4.17; fixed in 3.4.18): both bypass `SAFE_FOR_TEMPLATES` through nested `form`
elements, and Swagger UI's only call is `sanitize(html, {FORBID_TAGS: ["style", "form"], ...})`
without that mode, so it is not affected. They are suppressed with that reason until
2027-03-31 or the next Swagger UI release (`security/sca/dependency-check-suppressions.xml`).

**Verification.** Dependency-Check re-run: 10,084 dependencies, 0 vulnerable, 6 suppressed
(these two and RA-01), CVSS gate 7 passed. `npm audit`: 0 in the front end.

