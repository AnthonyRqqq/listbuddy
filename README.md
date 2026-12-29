# ListBuddy

Inventory tracking prototype using React/Vite, PrimeReact, GraphQL, Express, and MongoDB. Requirements and milestones are in [PROJECT_PLAN.md](PROJECT_PLAN.md); verification and known defects are in [docs/BASELINE.md](docs/BASELINE.md).

## Setup

Prerequisites: Node.js 22 (verified with 22.19.0), npm, and an accessible MongoDB replica set or sharded cluster (local or hosted). Inventory writes require transactions; standalone MongoDB returns a configuration error. From the repository root:

```sh
npm run setup
```

Copy `server/.env.example` to `server/.env` if no configuration exists. Do not overwrite an existing configuration. Set `MONGO_URI` to a dedicated development database, such as `mongodb://127.0.0.1:27017/listbuddy_dev`. Set `JWT_SECRET` to a private random value of at least 32 characters. Generate one with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"` and keep it out of version control. Startup fails if the secret is absent or too short. Changing it invalidates existing tokens; log out and log in again.

```sh
npm run dev
```

Open http://localhost:3000/lists. Vite proxies `/graphql` to port 3001. If changing the backend port, update `client/vite.config.js` too. The backend loads `server/.env` independently of the working directory and uses a ten-second server-selection timeout if MongoDB cannot be reached (DNS lookup can take longer).

The inventory screen supports nested categories, multiple memberships, reusable locations with versioned renaming, decimal stock, search, descendant-category/location filtering, exact unit totals, and conflict recovery. Owners share categories with registered accounts as viewers or editors. Shared Lists shows accessible inventory; editors can update contents/stock and link/unlink editable categories. Owners can move categories and explicitly confirm permanent item or empty-category/unreferenced-location deletion. Earlier records remain at `/legacy-lists`, excluded from canonical totals until migration.

On Windows PowerShell, use `npm.cmd` instead of `npm` if execution policy blocks `npm.ps1`.

## Environment

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | Required backend database URI in `server/.env`. |
| `JWT_SECRET` | Required private token-signing secret, at least 32 characters. |
| `PORT` | Backend port, default 3001. |
| `NODE_ENV` | Set to production to serve the built frontend from Express. |
| `VITE_GRAPHQL_URL` | Optional frontend build-time API URL override in `client/.env`; defaults to `/graphql`. |

The client sends bearer tokens. Owned inventory and legacy operations enforce ownership; shared inventory uses inherited viewer/editor grants with filtered relationships. Inventory writes serialize per owner inside database transactions, including grant changes and legacy reference writes. Earlier-list writes use four typed compatibility operations with ownership and reference guards; generic record/JSON mutations are removed. Migration and release hardening remain incomplete; use this prototype for development only.

## Synthetic demo

With MongoDB running locally, run `npm run seed`. It targets only `mongodb://127.0.0.1:27017/listbuddy_demo`, ignores `.env` and `MONGO_URI`, never deletes records, and refuses databases containing documents. Run one seed process at a time.

The fixture creates a Workshop category, Shelf A location, and Washers item with quantity 24. To view it, point `server/.env` at the demo database, restart, and open `/legacy-lists`. Login: `demo@example.com` / `local-demo-only`. These are public synthetic credentials.

Seeding is not transactional; a failed run can leave partial demo records. Inspect that dedicated database before retrying. The script never clears it automatically. Fixtures represent the current schema, not planned multi-location decimal stock.

## Checks

```sh
npm run lint
npm test
npm run build
# All three, stopping on failure:
npm run check
```

Tests use Node's built-in runner, model validation, and isolated model doubles without loading `.env` or connecting to MongoDB. They do not prove database persistence or browser behavior. Build artifacts under `client/dist` are ignored.

### Database and browser verification

```sh
npm run build
# Local disposable replica set: does not need Atlas or configured credentials.
npm run test:e2e:local
# Alternatively, a separate test database on the configured replica set:
npm run test:e2e
# Verify locked installs and all checks in a new temporary copy:
npm run verify:fresh
```

Browser checks require Google Chrome (or `PLAYWRIGHT_CHANNEL=msedge`). `test:e2e:local` starts a temporary local replica set using mongodb-memory-server, supplies its URI only to the test child, runs the suite, and stops/cleans the server. Its first run may download the MongoDB binary into `node_modules/.cache/mongodb-binaries`. It also verifies that a separate standalone server refuses writes without partial data. `test:e2e` and `verify:fresh` instead require configured credentials that can create/drop a separate test database on a transaction-capable MongoDB server. All tests generate a `listbuddy_test_` name, verify it starts empty, and remove only their own test database. No preserved inventory database is used for test writes. A hard interruption can leave a temporary database/process; the test database name is logged.

The smoke test runs the built frontend and real API, checks synthetic seeding/refusal to reseed, signup, rejected login, returning-user login, category/item creation, reload persistence, and deletion. It also verifies the new stock model directly against MongoDB and GraphQL. `verify:fresh` installs from all three lockfiles in a temporary source copy, runs lint/unit tests/build, and runs the smoke test there. Credentials are supplied in memory, not copied into the temporary checkout. The temporary directory is retained for inspection.

The smoke runner uses a fresh in-memory signing secret and also exercises typed inventory creation, shared membership, exact decimal persistence, unlinking, ownership rejection, and simultaneous edits where exactly one update succeeds. It never replaces your configured signing secret.

Milestone 2's additive stock schema, typed operations, precision limits, compatibility rules, and remaining migration work are documented in [docs/INVENTORY_MODEL.md](docs/INVENTORY_MODEL.md).

For a local static-serving check, build, set `NODE_ENV=production`, and run `npm start`. Express handles `/graphql` before the frontend fallback. Deployment and recovery steps are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); unresolved release gates are in [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md).

## Manual workflow verification

On a dedicated development database, verify signup/login, category/location creation, location renaming, category moves, confirmed deletion, multiple-category items, decimal stock, search/filters, editing, conflict recovery, and unlinking in `/lists`. Share a category with a second registered account and verify viewer/editor behavior in Shared Lists. Earlier-list creation/deletion remains at `/legacy-lists`. Smoke coverage includes owner/collaborator browser workflows, hidden relationships, revocation with draft retention, mobile width, keyboard dialog focus/creation/deletion, validation and failed-load recovery, transaction rollback, and concurrent move/link/delete/stock/revocation scenarios.


## Migration reporting and rehearsal

```sh
npm run migration:report -- --demo
npm run migration:rehearse -- --demo
```

These commands use synthetic fixtures by default only when `--demo` is explicit. The reporter can read an approved JSON snapshot with `--input`; the rehearsal imports that copy into its own temporary replica set and verifies persistence, exact totals, idempotence and rollback. Neither command connects to the configured inventory database. See [docs/MIGRATION.md](docs/MIGRATION.md) for the format, review decisions and limits. No production migration command is provided.

Compatible dependency updates pass local checks. The client audit is clear at the latest checkpoint; remaining server critical/high advisories block release. See the [release checklist](docs/RELEASE_CHECKLIST.md) for evidence and next steps.
