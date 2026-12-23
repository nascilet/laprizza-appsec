# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's
**[Report a vulnerability](../../security/advisories/new)** button (Security tab), not in
a public issue. Include the affected component and version (commit), the steps to
reproduce, and the impact you observed.

| Step | Target time |
|------|-------------|
| Acknowledgement | 3 working days |
| Triage and severity (CVSS 4.0) | 7 days |
| Fix for Critical / High | 14 / 30 days |
| Fix for Medium / Low | next release |

You will be credited in the advisory unless you prefer otherwise. Testing must stay on
your own local deployment (`security/dast/stack.sh up`): never test a live server,
other users' data or denial of service.

## Supported versions

Only the latest commit of `main` receives fixes.

## How this repository stays secure

- Every pull request and push to `main` runs the security pipeline
  (`.github/workflows/security.yml`): secrets, SAST, SCA, IaC, container and DAST
  scans, with gates on high and critical findings.
- Findings are tracked in DefectDojo; accepted risks are justified in
  `security/reports/risk-acceptance.md`.
- Dependencies, base images and GitHub Actions are updated weekly by Dependabot.
