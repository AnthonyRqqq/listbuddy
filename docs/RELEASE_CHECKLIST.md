# Release evidence and remaining gates

Checkpoint: 2026-12-29. This is a development candidate, not a production approval.

## Local verification

- [x] 27 backend/helper tests pass, including deterministic reports, ambiguous-data rejection, precision decisions, stale report rejection and rollback refusal after edits.
- [x] Frontend lint and production build pass. The existing JavaScript bundle-size warning remains (approximately 643 kB minified).
- [x] Full local replica-set/browser suite and standalone write-rejection check pass after dependency updates.
- [x] Account signup/login, rejected credentials, owner inventory/legacy CRUD, persistence, nested categories, exact totals, locations, filters, stale edits, moves/deletions, inherited sharing, revocation and concurrent writes pass.
- [x] Chrome desktop and 390px viewport checks pass for owners/editors/viewers. Keyboard dialog focus, Escape restoration, creation/deletion, failed-load retry and draft retention pass.
- [x] Synthetic migration rehearsal passes with two owners, mixed legacy/canonical data, exact decimals, transaction rollback, idempotence, model validation, owner GraphQL views and exact pre-change restoration.
- [x] Deployment, backup/restore and rollback procedures are documented; their operational execution remains unchecked below.

## Dependency audit

Compatible updates were applied to server/client lockfiles with `npm audit fix --ignore-scripts`, without forced major upgrades. Application checks passed afterwards. Audit counts are the registry's package findings, not a measure of exploitability; rerun before release.

| Scope | Result at checkpoint |
| --- | --- |
| Client, including build dependencies | 0 vulnerabilities after compatible updates (previously 18) |
| Server production (`npm audit --omit=dev`) | 10: 3 critical, 6 high, 1 moderate (previously 23 total) |
| Server including development dependencies | 13: 3 critical, 9 high, 1 moderate |

Remaining production chains include Apollo Server / GraphQL Tools / uuid, MongoDB driver / Mongoose, and bcrypt / node-pre-gyp / tar. The audit recommends major upgrades for Apollo Server, MongoDB/Mongoose and bcrypt; development findings also include nodemon's notifier/semver chain. Do not use a forced audit upgrade without adapting integration APIs, runtime requirements, model/session hooks and native builds. Refresh advisory details rather than treating these counts as permanent.

- [ ] Upgrade the server dependency families, investigate remaining transitive findings, and rerun all local checks plus a fresh platform-native install. Current critical/high findings block release.
- [ ] Re-audit root, client and server lockfiles immediately before release and record accepted residual risks, if any.

## Operational gates

- [ ] Select deployment/runtime versions and verify a fresh locked install/build on that platform.
- [ ] Verify HTTPS, origin/CORS restrictions, request/rate limits, log redaction, readiness, graceful shutdown and transaction-capable database connectivity.
- [ ] Restore a preserved-data backup into an authorized isolated target and record counts, indexes, totals and recovery time.
- [ ] Authorize source inventory inspection/export, resolve migration issues/decisions, and rehearse that approved copy. Only synthetic copies have been rehearsed so far.
- [ ] Implement/review a production maintenance/apply/journal/recovery path before authorizing any live migration.
- [ ] Verify the exact deployed API/client pair, monitoring and rollback on staging, then approve production publication.
- [ ] Complete native mobile-browser and screen-reader review if those platforms are included in the release support matrix. Viewport emulation is not that review.

Atlas connectivity and the previously reported Git authentication failure have not been repaired or retested by this checkpoint. Local verification uses disposable servers and does not depend on either. No remote push or deployment is included in these results.
