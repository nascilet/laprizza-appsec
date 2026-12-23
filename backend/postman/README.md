# Postman API tests

One collection per User Story. Each collection lists its required variables in its description. Set the variables in a Postman environment and never put credentials in the collection files.

| Collection | User Story | Notes |
|---|---|---|
| `WEB01-spa-integration` | WEB01 | Back-end contract used by the SPA |
| `WEB05-business-management-pages` | WEB05 | Creates its own data on every run |
| `AA01-local-authentication` | AA01 | |
| `AA02-external-identity-provider` | AA02 | Needs `GOOGLE_*` configured and access to accounts.google.com |
| `AA03-internal-role-resolution` | AA03 | |
| `AA04-secure-session-handling` | AA04 | Empties the cookie jar before every request |
| `AA05-authorization-enforcement` | AA05 | |
| `AA07-secure-account-activation` | AA07 | |
| `BCK12-customer-orders` | BCK12 | Seeded catalogue; creates real orders and releases the marker it used |
| `BCK13-kitchen-resources` | BCK13 | Imports and activates a kitchen; creates and activates a timing-rules version |
| `BCK14-preparation-plans` | BCK14 | Planning service running, active kitchen and timing rules (run BCK13 first); changes the Active preparation plan |
| `BCK15-plan-amendments` | BCK15 | Same prerequisites as BCK14; revises and replaces the Active preparation plan |
| `BCK16-preparation-executions` | BCK16 | Same prerequisites as BCK14, plus `customerEmail`/`customerPassword` and `adminEmail`/`adminPassword`; submits an order, changes the Active preparation plan and starts its two pizzas |
| `BCK17-activity-progress` | BCK17 | Same prerequisites as BCK16; starts two pizzas and records the assembly and cooking of the first one |
| `WEB11-plan-data-and-timeline` | WEB11 | Same prerequisites as BCK14; creates a Proposed plan and reads its inputs |
| `AA09-audit-trail` | AA09 | Same prerequisites as BCK14, plus `adminEmail`/`adminPassword`; creates a Proposed plan and reads the audit trail |
| `AI01-bill-of-materials` | AI01 | Planning service running, `PLANNING_DEMO_ENABLED=true`, seeded catalogue; confirms one actual order (withdraws its stock) |
| `AI02-requirements-planning` | AI02 | Planning service running, `PLANNING_DEMO_ENABLED=true` |
| `AI05-ai-service-access` | AI05 | |
| `VIS03-assembly-line` | VIS03 | Imports and activates a kitchen configuration; `spaUrl` must serve the SPA assets |
| `WEB07-ai-configuration` | WEB07 | |

## Environment

Copy `local.postman_environment.example.json`, fill in the passwords of the bootstrap accounts (the `BOOTSTRAP_*` values of the back end) and import it into Postman.

## Command line

```bash
npx newman@6 run backend/postman/AA04-secure-session-handling.postman_collection.json \
  -e my-local.postman_environment.json
```

Check the `test-scripts` and `prerequest-scripts` rows of the summary as well as `assertions`: a script error is not reported as a failed assertion.

The AI02 collection exercises both the demonstration scenario and a forecast created through WEB07. The VIS03 collection imports a copy of the back-wall kitchen seed. Keep its request bodies in sync with that seed when the layout changes.