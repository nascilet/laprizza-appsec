# Pipeline runs

## Jenkins

The [Jenkinsfile](../../../Jenkinsfile) run end to end on 2026-12-26 by the local Jenkins of
[`ci/jenkins`](../../../ci/jenkins/run.sh) (Jenkins 2.580.3, configured as code), on commit
`98afa44`, with the SonarQube stage pointed at a local SonarQube server. Result: **SUCCESS**
in 54 minutes.

![Jenkins pipeline overview](jenkins-pipeline.png)

| Stage | Result |
|-------|--------|
| Secrets - gitleaks | full history, no leaks |
| SAST - Semgrep | no findings at ERROR severity |
| SAST - SonarQube | 1,728 back-end and 1,158 front-end unit tests with coverage, quality gate passed |
| SCA - npm audit | no high or critical advisory |
| SCA - OWASP Dependency-Check | skipped by design: it runs weekly or with `DEPENDENCY_CHECK=true` (first NVD download about an hour); run separately, [results](../sca/dependency-check.md) |
| IaC - Trivy, Bicep and hadolint | Bicep compiled and scanned, five Dockerfiles linted, no high or critical misconfiguration |
| Containers - Trivy and SBOM | five images built with BuildKit, no fixable high or critical CVE, CycloneDX SBOM each |
| DAST - OWASP ZAP and pentest | CSP smoke test in Chromium; ZAP baseline 0 failures (65 rules pass); authenticated ZAP API scan 0 failures (103 rules pass, 2 warnings explained in the findings register); pentest 22/22 |
| Post - DefectDojo | skipped: no DefectDojo server configured for this run; the reports are archived as build artifacts and import into DefectDojo with `security/defectdojo/upload_reports.py` |

Getting there found four problems that only a fresh, containerised agent shows, all fixed in
the repository: Docker without BuildKit and Compose on the agent; ZAP's work folder in the
agent's `/tmp`, which the host's Docker daemon cannot mount; the test MongoDB downloaded by
every test process at once on a cold cache (dependencies are installed with
`--ignore-scripts`); and a Node.js older than the Angular CLI accepts.

## GitHub Actions

The main pipeline: [CI](../../../.github/workflows/ci.yml) (build, unit and end-to-end tests,
secrets) and [Security](../../../.github/workflows/security.yml) run on every push and pull
request, Security also weekly. First green Security run on GitHub, commit `0a20181`:
[run 51881548462](https://github.com/nascilet/laprizza-appsec/actions/runs/51881548462) -
gitleaks, Semgrep, CodeQL, npm audit, Trivy (configuration and five images, with SBOMs), and
the ZAP baseline and authenticated API scan, all passed. Skipped until they are configured:
SonarQube (needs a `SONAR_TOKEN`), the DefectDojo import (needs a server reachable from
GitHub) and Dependency-Check (weekly). The pentest runs in Jenkins and locally.
