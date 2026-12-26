# DefectDojo

DefectDojo 3.6.200, started with `security/defectdojo/dojo.sh up`. Product **LaPrizza**, two
engagements: *Local verification*, the first assessment before any fix (2026-12-23), and
*CI/CD*, which every pipeline run re-imports into with `upload_reports.py` - one test per tool,
so DefectDojo keeps a history: findings that stop being reported are closed, new ones open.

![CI/CD engagement](defectdojo-engagement.png)

State after re-importing the reports of the green GitHub run (commit `0a20181`) and the
Dependency-Check run of 2026-12-26:

| | Count |
|---|---|
| Active critical or high | **0** |
| Active medium and low | 47 - Ubuntu packages without a fix in the backup job's base image (below the pipeline's gate, followed by the weekly image scan) and 5 low IaC hints |
| Informational | 7 |
| Under a risk acceptance | 662, in six acceptances that mirror the [risk register](../risk-acceptance.md) and the findings register, each with its reason and an expiry date after which the findings reopen |

| Acceptance | Findings | Expires |
|---|---|---|
| RA-01 minimatch ReDoS through nodemon (development only) | 4 | 2027-03-31 |
| RA-02 CSP `style-src 'unsafe-inline'` | 1 | 2027-03-31 |
| RA-03 Debian CVEs without a fix in the planning-service image | 646 | 2027-01-31 |
| RA-05 Go runtime CVEs in `mongodump` (backup job) | 5 | 2027-03-31 |
| SEC-15 not affected: DOMPurify inside Swagger UI | 4 | 2027-03-31 |
| SEC-13 reviewed ZAP API warnings | 2 | 2027-03-31 |
