# SonarQube

SonarQube Community Build 26.12, Sonar way quality gate (no new issues, coverage of new code
at least 80 %, duplication under 3 %, every hotspot reviewed). Analysed by the Jenkins pipeline
(`SAST - SonarQube` stage) on 2026-12-26, 70,364 lines of JavaScript, TypeScript, HTML, CSS,
Bicep, Docker, Python and shell.

![SonarQube dashboard](dashboard.png)

| | First analysis | After the fixes |
|---|---|---|
| Quality gate | Passed (first analysis has no new code) | **Passed**, with coverage on new code |
| Security | **E** - 7 vulnerabilities | **A** - 0 |
| Reliability | **D** - 21 bugs | **A** - 0 |
| Maintainability | A - 34 code smells | A - 15 |
| Security hotspots | reviewed | reviewed (A) |
| Unit-test coverage | not measured | 85.9 % |
| Duplication | 1.3 % | 1.3 % |

What was done with each issue (fixed, or reviewed with its reason) is in the
[findings register](../findings.md) under SEC-14 and the reviewed SonarQube results; the
exceptions are listed with their reasons in `sonar-project.properties`.

Community Build does not run taint analysis (injection from a request to a query or a
response). That is covered by CodeQL (`security-extended`) and Semgrep in the same pipeline,
and by the authenticated ZAP API scan and pentest cases PT-12, PT-13 and PT-22.

To reproduce: start a SonarQube server, then `SONAR_HOST_URL=... SONAR_TOKEN=... ci/jenkins/run.sh`,
or run `npm run test:coverage` in `backend/` and `frontend/` and the scanner at the repository root.
