# Deployment and recovery runbook

Status: local application and synthetic migration checks pass. Production release is blocked by the remaining server dependency advisories and the unchecked operational gates in [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md). No deployment, preserved-data backup/restore, or live migration has been performed.

## Build and configuration

Record the exact source revision, all three lockfiles, Node/npm versions, build output and check results for each candidate. This checkpoint was verified with Node 22.19.0 and npm 10.9.3 on Windows. Choose and verify the supported deployment runtime during the server dependency upgrade; do not infer platform support from this local run.

```sh
npm run setup
npm run check
npm run migration:rehearse -- --demo
npm run test:e2e:local
```

The application artifact needs `server/`, its production dependencies, and the matching `client/dist/` at the repository-relative path expected by Express. Build tools and the development server are not needed to serve that artifact. Install production server dependencies from the lockfile on the target platform; native bcrypt dependencies must work there. Do not copy a Windows `node_modules` tree onto another OS.

Inject backend configuration through the deployment's secret/environment facility:

| Variable | Deployment value |
| --- | --- |
| `NODE_ENV` | `production`, enabling Express static assets and SPA fallback |
| `PORT` | Private application listener port, default 3001 |
| `MONGO_URI` | Explicit application database on a transaction-capable replica set or sharded cluster |
| `JWT_SECRET` | Private random secret, at least 32 characters; shared by replicas |
| `VITE_GRAPHQL_URL` | Build-time client setting only; default `/graphql` supports a single origin |

Run `npm start` under the chosen process supervisor. Keep database credentials and signing secrets out of source, build assets and logs. Changing `JWT_SECRET` invalidates existing sessions. Existing environment variables take precedence over the optional local `server/.env` file.

Terminate HTTPS at the deployment edge and restrict direct listener/database access. Before public release, verify the chosen origin/CORS policy, request limits, login/GraphQL abuse controls, timeouts and logging redaction. Current application code uses permissive CORS and has no application rate limiter; this runbook does not claim those controls are implemented. Inventory reads load complete owner snapshots; establish capacity limits before large-scale use.

A process starting successfully does not prove database transaction support. On an isolated staging database, exercise an authenticated create/edit/delete transaction and verify no partial writes after failure. Verify `/lists` and deep-link reloads serve the same build, anonymous inventory requests fail, and owners/editors/viewers retain their intended access. There is no dedicated readiness endpoint yet; configure and verify readiness/graceful shutdown before rollout.

## Backup and restore drill

Perform this only during the separately authorized data phase. Select and record the source database, backup destination, retention/access controls, timestamp and application revision. Pause all application, worker and administrative writes for the entire selected-database dump and validation window. The application currently has no maintenance switch; the operator must enforce the pause at the deployment boundary.

Use the deployment's supported snapshot facility or MongoDB Database Tools. `mongodump` exports documents plus metadata/index definitions and supports compressed archives. A selected-database dump is not a substitute for a coordinated live backup strategy. [MongoDB mongodump reference](https://www.mongodb.com/docs/database-tools/mongodump/)

Illustrative command structure, with reviewed private tool configuration files supplying connection credentials (replace every placeholder before execution):

```sh
mongodump --config=/private/source-tools.yml --db=SOURCE_DATABASE --archive=/private/listbuddy.archive.gz --gzip
mongorestore --config=/private/restore-tools.yml --archive=/private/listbuddy.archive.gz --gzip --nsInclude="SOURCE_DATABASE.*" --nsFrom="SOURCE_DATABASE.*" --nsTo="ISOLATED_RESTORE_DATABASE.*" --stopOnError
```

Restore into a newly created, verified-empty isolated target. Namespace mapping changes the restored database name; it does not modify the original. Match supported server/feature-compatibility versions and tool versions. Do not add `--drop` to an existing target as a shortcut. [MongoDB mongorestore reference](https://www.mongodb.com/docs/database-tools/mongorestore/), [restore compatibility](https://www.mongodb.com/docs/database-tools/mongorestore/mongorestore-behavior-access-usage/)

Check successful exit codes, restored collection counts, IDs, indexes (including unique email), ownership, references, decimal totals, representative notes and access behavior. A zero-error command that restored zero records is not evidence of recovery. Record backup integrity checks and recovery time. Use the restored copy for the authorized snapshot/export review and [migration rehearsal](MIGRATION.md); the JSON report alone is not a backup. These commands have been documented, not executed against preserved data.

## Rollout and rollback

1. Resolve release blockers; retain the last known-good artifact and its configuration reference. Verify the backup restore drill and stage the exact candidate against a separate database.
2. Establish a maintenance window when data changes are involved. Confirm every writer is paused. Record the approved source/report and verify there has been no drift. There is currently no production migration apply command: do not repurpose the disposable runner by replacing its URI.
3. Deploy the matching API/client artifact. Run the account, inventory, sharing and transaction checks on the approved target. Monitor startup failures, GraphQL errors, transaction conflicts and latency before reopening writes.
4. For an application-only rollback, restore the previous API/client pair only after proving it understands the current data. Do not route traffic to a legacy-only writer after canonical stock has been edited; legacy quantity/location fields are no longer authoritative.
5. For a data rollback while writes remain paused, restore the verified backup into a new isolated database, compare it, and switch configuration only after explicit review. Retain the failed database for diagnosis. The synthetic journal rollback demonstrates precondition checks but is not a production restore tool.
6. If writes resumed, preserve both versions and reconcile subsequent changes. A blind restore would erase valid edits. Rotate secrets only when appropriate and account for resulting session invalidation.

Before first release, name an operator and rollback decision-maker, define acceptable data loss/recovery time, exercise the target-specific procedure, and record actual outcomes in the release checklist.
