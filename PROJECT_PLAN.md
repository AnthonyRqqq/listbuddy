# ListBuddy Inventory App Roadmap

Status: Milestones 1–3 complete. Core milestone 4 workflows now include transaction-coordinated category moves, confirmed owner deletion, reference guards, sharing, search, exact totals, and stock editing. Full keyboard/mobile acceptance and milestone 5 migration/release work remain. Database/browser verification can run on a disposable local replica set without Atlas. Preserved inventory is unchanged. See [docs/BASELINE.md](docs/BASELINE.md) and [docs/INVENTORY_MODEL.md](docs/INVENTORY_MODEL.md).

## Summary

Build an inventory tracking app for personal and shared use. The first release requires an account and supports nested shareable categories, items belonging to multiple categories, and decimal stock quantities across multiple locations with optional units.

This document is the living project checklist. Update checkboxes, decisions, and completion evidence as work progresses. The initial implementation step creates this roadmap only; application milestones are separate development work.

## Existing foundation

Repository inspection found:

- React/Vite frontend using PrimeReact and Apollo Client.
- Express/GraphQL backend using MongoDB/Mongoose.
- Models for users, categories, items, locations, and notes.
- Account forms and basic list/item creation and deletion controls; runtime behavior still needs verification.
- An unfinished update resolver, no API request authentication enforcement, relationship cleanup defects, and item creation assigning a category ID to a location field.
- No checked-in inventory datasets or tests. The seed script references an absent file.

The initial findings above describe the repository before implementation. Existing inventory records have not been inspected. The README now contains project setup and verification instructions; baseline tests use isolated databases on the configured MongoDB server.

## Agreed product behavior

- Accounts are required, and MongoDB stores inventory data.
- Categories can nest, and every category can be shared individually.
- Owners add registered users by email as viewers or editors.
- Children inherit ancestor access. Direct sharing can add or strengthen access but cannot revoke inherited access.
- An item can belong to multiple categories. Access through any category grants access to that item; the strongest applicable role wins.
- Each item can have stock at multiple locations, with nonnegative decimal quantities and optional units per stock entry.
- Units can differ between locations. Totals remain separated by unit; there is no automatic conversion.
- Editing an item changes the same item everywhere it appears. The interface must communicate this behavior.

## Milestone 1: Establish a reproducible baseline

Dependencies: none.

- [x] Document installation, environment variables, local startup, and build commands.
- [x] Verify existing account and inventory workflows and record confirmed defects.
- [x] Repair missing or misleading scripts, including the seed command.
- [x] Establish lint/build checks and a minimal backend test harness.
- [x] Create synthetic development fixtures. Keep real-data inspection as a separately authorized phase.

Completion criteria: a fresh checkout can run with a development database, and known failures are documented.

## Milestone 2: Define and implement the inventory model

Dependencies: milestone 1.

- [x] Retain the current stack as the default.
- [x] Give categories one optional parent, prevent cycles, and support arbitrary nesting.
- [x] Represent item membership in multiple categories explicitly.
- [x] Replace the item's single quantity/location fields with stock entries containing location, decimal quantity, and optional unit in the canonical model and default UI; preserve unmigrated records on the legacy path.
- [x] Use decimal-safe storage and arithmetic, transmitting quantities as decimal strings through GraphQL.
- [x] Give each canonical item and category an owner. Make locations reusable across that owner's items.
- [x] Allow unspecified locations and units; total unspecified units separately.
- [x] Keep cross-category item membership within the same owner's inventory for the first release.
- [x] Document migration requirements for existing quantities, category membership, and malformed location references before changing stored data.

Implemented model: Decimal128 stock, decimal-string GraphQL reads/writes, exact per-unit totals with item deduplication, owner/location validation, single-parent categories, and canonical item category IDs. Typed operations create owned records and replace item contents with an atomic version check. The default `/lists` UI uses the authenticated `myInventory` snapshot and typed mutations; `/legacy-lists` retains earlier records without silently converting them. Persisted fixtures and browser workflows meet the milestone completion criteria. Category moves/deletions were never part of that fixture criterion and remain unavailable pending their milestones 3–4 safeguards. Executable migration/rehearsal belongs to milestone 5; milestone 2's migration requirements are documented.

### Milestone 2 completion checkpoint

- [x] Add optional `Category.parent_category` with iterative ancestor validation (same owner, existing canonical ancestors, cycle rejection).
- [x] Add optional `Item.category_ids` with unique, existing, same-owner membership validation.
- [x] Expose canonical relationship reads separately from legacy arrays; prevent canonical fields and dotted-path updates through the generic create API.
- [x] Verify persisted nested/multiple-membership fixtures and deduplicated mixed-unit totals in the isolated database/browser smoke runner.
- [x] Introduce explicit validated inventory creation and full item replacement, deriving owners from verified tokens. Pulled the necessary identity/signing-secret setup forward from milestone 3.
- [x] Reject stale and simultaneous item edits with atomic version checks; verify unlinking preserves the item and remaining memberships.
- [x] Restrict legacy writes and block canonical item/category and all location deletion through the legacy API, preserving references until explicit deletion is implemented.
- [x] Transition default frontend reads/forms from legacy arrays and quantity to canonical memberships and stock; keep legacy behavior explicit until migration.
- [x] Add an owner-scoped inventory snapshot, unassigned-item view, separate unit totals, loading/error states, and explicit conflict reload that preserves drafts until discarded.
- [x] Verify new owner workflows in a browser, including mobile-width stock editing, and retain earlier-list smoke coverage.

Verification at this checkpoint: 14 backend tests, frontend lint, and production build pass (existing bundle-size warning). `npm.cmd run test:e2e` passes owner-isolated snapshots, legacy exclusion, typed writes, decimal precision, concurrency rejection, and both earlier/new browser workflows. New browser coverage includes nested category creation, two locations, multiple membership, exact mixed-unit totals, reload persistence, stale-draft recovery, unlinking, empty stock, and a 390px viewport. The runner removes only its randomly named database. No preserved inventory was read or changed. The previous checkpoint configured a private ignored local `JWT_SECRET`.

Next session: continue from the migration/release checkpoint at the end of this plan. Upgrade the server dependency families and rerun the local checks, then address the remaining operational release gates. Preserve the transaction coordinator for every inventory writer. Migration tooling remains separate from authorization to inspect/apply changes to preserved inventory.

Completion criteria: fixtures demonstrate nested categories, shared item membership, and stock across locations with mixed units without duplicate counting.

## Milestone 3: Enforce authentication and sharing

Dependencies: milestone 2.

- [x] Send account tokens with frontend requests and validate them in GraphQL context.
- [x] Derive identity from the authenticated session instead of caller-supplied user IDs.
- [x] Move the signing secret into environment configuration.
- [x] Centralize inherited access in canonical sharing operations; legacy operations explicitly enforce owner-only access and filter nested references.
- [x] Reserve sharing changes, category moves, and category deletion for owners.
- [x] Allow editors to manage item contents and stock; reserve permanent item deletion for its owner.
- [x] Treat removing an item from a category as unlinking it, retaining the item and its other memberships.
- [x] Prevent access to a shared item from exposing other categories or other items the user cannot access.

Sharing and management mutations enforce ownership; editors can update contents/stock and link/unlink editable categories. Permissions and relationship validation execute inside per-owner serialized transactions. Revocation and editor writes have a consistent transaction order; a later edit cannot commit using a revoked grant.

Completion criteria: automated tests prove ownership, inherited sharing, direct sharing, and access revocation across nested categories and shared items.

## Milestone 4: Complete the core inventory workflows

Dependencies: milestones 2 and 3.

- [x] Provide category paths/descendant filtering, item detail cards, name search, and location filters.
- [x] Implement owner item creation, owner/editor editing, category linking/unlinking, and stock editing across locations.
- [x] Show totals grouped by unit, counting each item once in aggregate views, including exact filtered totals.
- [x] Provide owner-managed locations and category sharing controls.
- [x] Keep unassigned items accessible to their owner.
- [x] Block category deletion until children and item memberships have been moved or removed.
- [x] Block location deletion while stock entries or legacy records reference it.
- [x] Serialize inventory writes, sharing, moves and deletion per owner using MongoDB transactions and a shared revision write.
- [x] Add clear loading, empty, validation, permission-denied, and failure states.
- [x] Support usable layouts and keyboard interaction on desktop and mobile browsers.

Completion criteria: an owner and collaborator can perform the agreed workflows end to end without database manipulation.

## Milestone 5: Validate and prepare the first release

Dependencies: milestones 1–4. Introduce explicit API operations alongside the workflows that need them; complete removal of unrestricted operations here.

- [x] Replace unrestricted generic record operations with explicit, validated GraphQL operations for inventory and sharing workflows.
- [x] Validate quantities, units, relationships, and allowed changes on the server.
- [x] Prevent stale stock edits from silently overwriting newer changes through typed item writes, with explicit frontend conflict/reload handling.
- [x] Implement an idempotent migration report and disposable-copy rehearsal; do not inspect or migrate preserved inventory without the separately authorized data phase.
- [x] Test migrations against disposable copies before applying them to preserved data.
- [x] Document deployment configuration, backup/restore, and rollback procedures.
- [ ] Run a release checklist covering account access, inventory editing, sharing, responsive behavior, and error handling.

Completion criteria: acceptance tests pass, and deployment and recovery procedures are documented.

## API and data compatibility checklist

- [x] Replace client-selected table names and unrestricted JSON writes with explicit inventory and sharing inputs and operations.
- [x] Remove reliance on supplied user IDs for authorization; use verified request identity.
- [ ] Replace the single item quantity/location interface with stock entries and decimal-string quantities.
- [x] Expose category hierarchy, multiple item memberships, and effective access without leaking inaccessible relationships.
- [x] Update frontend queries, mutations, forms, and cache handling alongside backend interface changes.
- [ ] Inventory existing data and define migration/rollback steps before applying schema changes to preserved records.

## Acceptance tests

- [x] Fractional and zero quantities work; negative and malformed quantities are rejected.
- [x] Mixed units and unspecified units produce separate totals without duplicate counting.
- [x] Nested access inheritance and stronger direct child permissions work.
- [x] Multiple-category access uses the strongest role; revoking one grant preserves any remaining valid access path.
- [x] Unauthorized requests, expired tokens, forged user IDs, and unauthorized relationship changes are rejected for the implemented operations.
- [x] Category cycles are rejected, including opposing concurrent public moves.
- [x] Unlinking preserves an item and its other memberships; permanent deletion follows owner permissions.
- [x] Category and location deletion respect referenced data, including concurrent linking/stock writes.
- [x] Concurrent stock edits through the typed API cannot silently overwrite newer changes.
- [x] Owner, editor, and viewer workflows work in desktop and mobile browser layouts.

## Implementation defaults

These defaults were included in the proposed roadmap and can be revised explicitly before the affected milestone:

- Keep React/Vite, PrimeReact, GraphQL, Express, and MongoDB/Mongoose.
- Each category has at most one parent; each item has one owner and may belong to multiple categories owned by that same owner.
- Locations belong to an owner and can be reused across that owner's items.
- Use trimmed, case-sensitive unit labels; blank means unspecified. Unit aliases and conversion are deferred.
- Viewers read; editors manage item contents and stock. Owners manage sharing, category moves/deletion, and permanent item deletion.
- Deleting a category requires first moving/removing its child categories and item memberships. Deleting a referenced location is blocked.
- Preserve existing data until migration requirements are understood; do not assume configured database records are disposable.

## Deferred features

- Guest inventories, offline mode, and synchronization.
- Stock movement history and receiving/usage/transfer workflows.
- Purchasing and suppliers.
- Barcode workflows and low-stock alerts.
- Unit conversion and aliases.
- Expanded notes and related-item interfaces; retain existing capabilities while prioritizing core inventory workflows.

## Progress and decision log

| Date | Update |
| --- | --- |
| 2026-10-18 | Recorded repository baseline, agreed requirements, implementation defaults, milestones, and acceptance criteria. No application code or database records changed. |
| 2026-10-18 | Added baseline tooling, documentation, fixtures/seeder, and three passing isolated tests. Local MongoDB unavailable; persistence/browser verification remains open. |
| 2026-10-18 | Corrected database availability assessment: configured MongoDB connects and responds to ping outside the network-restricted sandbox. The earlier check covered only localhost. No inventory records read or changed. |
| 2026-10-18 | Completed milestone 1 with fresh locked installs and real browser/database workflows in isolated databases. Began milestone 2 with decimal stock schema, exact totals, GraphQL reads, validation tests, and migration documentation. Existing inventory remains untouched. |
| 2026-10-18 | Continued milestone 2 with additive category parents, canonical multi-category item membership, GraphQL relationship reads, legacy-write guards, and isolated persisted hierarchy fixtures. All 11 tests, lint, build, and database/browser smoke checks pass. Public writes, concurrency protection, UI transition, and migration remain open; checkpoint above records the next work. |
| 2026-10-18 | Added authenticated typed inventory creation and version-checked item replacement. Pulled bearer-token transport and environment signing-secret setup forward from milestone 3. Restricted legacy writes, blocked canonical/location deletion, and verified exact decimal writes, unlinking, ownership, and simultaneous edit rejection. All 14 backend tests, lint, build, and isolated database/browser checks pass. UI, authorized reads/sharing, hierarchy moves/deletions, and migration remain open. |
| 2026-10-18 | Completed milestone 2's canonical model and fixture criteria with an owner-scoped snapshot and default inventory UI. Verified nested categories, mixed-unit decimal stock, deduplication, conflict reload, unlinking, empty stock, and mobile width. Earlier records remain on `/legacy-lists`, excluded from canonical totals. Remaining moves/deletions and executable migration work are tracked in their original milestones 3–5, rather than extending milestone 2 beyond its model/migration-requirements scope. |

## Milestone 3 implementation checkpoint (2026-12-28)

Legacy top-level inventory reads now require verified identity and ownership. Account and category-list queries reject mismatched caller IDs; untyped legacy sharing grants no longer authorize category listing. Added anonymous/forged-identity regression tests; all 16 backend tests pass. This is a partial checkpoint, not completion of the authorization boundary.

Next: filter every nested relationship and account field, centralize effective access, restrict legacy write fields, then implement explicit viewer/editor grants and collaborator workflows. Nested legacy references remain an authorization gap. No preserved inventory was inspected or migrated.

Database/browser verification also passed: authenticated API checks, earlier-list workflows, and canonical inventory editing/conflict/mobile checks. The isolated test database was removed.

### Nested legacy read checkpoint (2026-12-28)

Added ownership-filtered nested resolvers for legacy items, subcategories, notes, locations, related records, and user inventory arrays. Populated documents are re-queried with authenticated ownership rather than trusted. Legacy sharing-user lists are suppressed, and primary-user details are limited to the current account. Generic create payloads now use per-model field allowlists. All 17 backend tests pass.

This remains partial milestone 3 work: audit raw relationship IDs and canonical nested paths, add adversarial GraphQL integration fixtures, then implement centralized effective roles and sharing. No viewer/editor grants or collaborator UI have been implemented. Preserve existing changes and do not mark the authorization boundary complete.

The isolated database/browser smoke suite also passed after these changes, including earlier-list and canonical inventory workflows. Its disposable database was removed.

### Sharing implementation checkpoint (2026-12-28)

Implemented explicit viewer/editor category grants, strongest inherited roles, sharedInventory with filtered memberships/parents and referenced locations, owner-only share management, editor content updates, and versioned link/unlink operations. Added owner sharing controls, shared inventory UI, read-only viewer controls, editor content and membership dialogs, and draft retention after revocation. Legacy endpoints remain owner-only; collaborators use the filtered shared snapshot. Fixed legacy category-as-location writes and filtered raw foreign relationship IDs.

Verification: 19 backend tests, lint, production build, and isolated API/browser smoke pass. Integration tests cover malformed legacy references, inheritance, stronger grants, alternate access paths, hidden data, version conflicts, revocation, editor unlinking, owner sharing UI, viewer/edit controls, and mobile width. Existing owner/legacy workflows still pass. No preserved inventory was inspected or migrated.

Next: search and descendant-category/location filters with exact filtered totals. Database-level transaction coordination for category moves/deletion and reference changes remains pending; those destructive canonical operations remain unavailable. Executable migration and release verification remain pending. Grants are checked per request; an already-authorized in-flight request may complete after revocation.

### Discovery and location checkpoint (2026-12-28)

Added name search, descendant-category and location filtering (including unspecified locations), deduplicated exact filtered totals, and owner location renaming with version conflicts. Global totals remain separately visible. Owner/editor/viewer browser flows, location rename propagation, search/filter totals, stale writes, and mobile width pass. Current verification: all 20 backend/helper tests, lint, build, and isolated API/browser smoke pass; only the existing bundle-size warning remains.

Next concrete implementation: introduce a transaction coordinator that writes a per-owner revision record, thread sessions through model validation and all canonical/legacy reference-changing writers (including grants), then add owner-only category move/delete, location delete, and permanent item delete. Require transaction-capable MongoDB; fail clearly rather than falling back to a process-local lock. Verify opposing moves, concurrent link/delete, stock/location-delete, and revocation/edit races before exposing these operations. After that, finish keyboard acceptance, replace generic compatibility writes, and implement/rehearse migration tooling on disposable fixtures. No preserved data or deployment was touched.

### Transaction and management checkpoint (2026-12-28)

Implemented a per-owner revision lock in MongoDB transactions for all inventory mutations, including legacy writes and sharing. Added AsyncLocalStorage session propagation for model queries/saves/validation. Added owner-only versioned category moves and category/location/item deletion with reference guards and confirmed UI controls. Completed milestone 3 permission requirements. No preserved records were changed.

Verification: 22 backend/helper tests, lint and build pass. The configured Atlas cluster was unreachable both inside and outside the sandbox, so added npm run test:e2e:local with a disposable real MongoDB replica set and a separate standalone rejection check. The full local suite passes: rollback of newly created referenced records and revision writes, opposing moves, link/delete and stock/location-delete races, revocation/edit ordering, owner management UI, and existing owner/editor/viewer workflows. Servers/databases are cleaned up. The root dependency audit is clean after compatible lodash/shell-quote updates; this is not a full server/client dependency audit.

Next: finish keyboard/mobile acceptance and generic API replacement, then implement migration reporting, disposable-copy rehearsal, and release documentation. All future reference writers must use the transaction coordinator; direct raw/bulk/admin operations are outside its guarantees. Production/local development inventory writes now require a replica set or sharded cluster. The live Atlas connectivity issue remains unresolved, but local verification no longer depends on it. Stop at this tested transaction boundary before opening migration work.


### Typed compatibility and keyboard checkpoint (2026-12-29)

Removed generic record mutations, unrestricted JSON inputs, and resolverlib. Earlier lists now use explicit create/delete category/item operations, deriving ownership from verified sessions. Writes share the inventory transaction coordinator. Creation validates names and bounded whole quantities; deletion protects canonical/partial records, nonempty lists and foreign references, and cleans owned backlinks. Added API regressions for authentication, ownership, canonical guards, invalid input, removed schema fields and reference cleanup. Existing earlier-list UI now uses these typed operations with labelled inputs, inline errors, retained drafts and duplicate-submit protection. Removed unused edit/expand buttons that had no behavior.

Completed milestone 4 acceptance for the implemented workflows in Chrome, including 390px responsive layouts for owner/editor/viewer. Added desktop/mobile keyboard dialog focus containment, Escape focus restoration, keyboard creation and confirmed deletion. Fixed focus restoration when conditionally rendered inventory dialogs unmount. Added failed initial-load retry and failed conflict-reload draft retention checks, alongside existing validation, empty-state, stale-write and revoked-permission coverage. Native mobile browsers and screen-reader audits are not covered by the viewport checks.

Verification: 22 backend/helper tests, frontend lint, production build, and local replica-set/standalone API/browser smoke suite. The existing production bundle-size warning remains. The browser suite serves client/dist, so rebuild before running it after client changes. No preserved inventory, deployment, Git credentials or remote state was changed.

Next concrete step: implement deterministic, read-only migration reporting over supplied snapshots/synthetic fixtures, flagging ambiguous ownership, malformed location references, cycles/multiple parents, duplicate memberships, partial canonical records, sharing and quantity conversion decisions. Then implement an idempotent apply/rehearsal path restricted to disposable copies, verify repeat runs and rollback, and document deployment/backup/restore/release checks. Do not begin inspecting or migrating preserved inventory without the separately authorized data phase. Atlas connectivity and the previously reported Git authentication failure remain external blockers for live verification/push; local work does not depend on either.


### Migration and release checkpoint (2026-12-29)

Implemented deterministic read-only JSON snapshot reporting and copy-only apply/rollback helpers. Reports validate owners/references, category cycles/multiple parents, malformed locations (including Category IDs), partial canonical records, sharing ambiguity, versions, dates and stock. Safe nonnegative integer quantities convert automatically; other legacy values require an exact decimal decision with a review reason. Valid memberships are deduplicated, canonical data is preserved, legacy fields remain, and migrated versions increment. Blocking issues suppress all changes. Fingerprints and recomputed plans reject stale/edited reports; rollback refuses any subsequent edits.

Added migration:report and migration:rehearse commands. The latter starts its own temporary MongoDB replica set, accepts no target URI/database, imports only an explicitly supplied snapshot or synthetic fixture, and validates BSON persistence, injected transaction rollback, exact per-owner totals, a no-op rerun, real model validation, owner GraphQL views and exact before-image restoration. The two-owner fixture mixes legacy nesting/membership/zero stock with canonical mixed-unit Decimal128 values and sharing. This is a small offline rehearsal, not a production apply tool or preserved-data authorization. No live exporter, durable migration journal, maintenance lock, batching, or production recovery command exists yet.

Added docs/MIGRATION.md, docs/DEPLOYMENT.md and docs/RELEASE_CHECKLIST.md. Backup/restore and deployment procedures are documented but have not been executed on preserved data or a target deployment. Local release checks pass; overall milestone 5 remains open because dependency and operational gates are unresolved.

Applied compatible server/client dependency updates without forced major upgrades. Client audit fell from 18 findings to zero. Server production audit fell from 23 findings to 10 (3 critical, 6 high, 1 moderate); including development dependencies, 13 remain (3 critical, 9 high, 1 moderate). Remaining chains include Apollo Server/GraphQL Tools/uuid, MongoDB/Mongoose, bcrypt/node-pre-gyp/tar and development nodemon/notifier/semver. These remain release blockers; do not label the application production-ready.

Verification after dependency updates: all 27 backend/helper tests, frontend lint, production build, mixed-inventory migration rehearsal, and the complete local replica-set/browser/standalone suite pass. The existing bundle-size warning remains. All temporary MongoDB processes completed cleanup. Prior working changes were retained; no remote Git operation, deployment, preserved inventory inspection, backup or migration occurred.

Next concrete step: review major upgrades for Apollo Server (including Express integration), MongoDB/Mongoose (including middleware/session and transaction behavior), bcrypt native packaging and development dependencies. Refresh advisory/runtime requirements first, update one compatible family at a time, and rerun unit tests, migration rehearsal and full local browser/transaction checks before proceeding. Then execute the target-platform install, operational hardening, backup/restore and staging release checklist within the appropriate authorization. Preserve the offline migration safety boundary; do not adapt its temporary-URI runner into a live migration shortcut.


### Experience redesign checkpoint (2026-12-30)

Approved direction: warm neutral/green styling, balanced desktop/mobile layouts, compact inventory list with detail views, and descriptions plus individual dated notes for items/categories/locations. New item/category documentation follows sharing; location documentation and earlier notes remain owner-only.

Started the visual foundation: shared color tokens, typography, responsive branded navigation, green PrimeReact theme, touch-sized inventory controls, list-oriented cards, focus indicators and reduced-motion support. Lint and production build pass. This is a partial foundation, not completion of the approved redesign; browser acceptance has not yet been rerun.

Next: complete application shell and account landing behavior, category navigation, responsive item detail panel and URL selection/filter state. Then implement descriptions and record-bound dated notes with versioning, transaction authorization and preserved legacy notes, followed by permission/browser/migration regression checks. The present cards still show their existing controls and stock details; those must move into contextual detail views. Do not mark redesign or documentation features complete.


### Workspace navigation checkpoint (2026-12-30)

Added a desktop category sidebar and responsive single-column layout, selectable compact item rows with expandable stock/actions, and URL-backed category/search/location/item selection. Updated browser workflows to open rows before editing. This is an intermediate redesign: dedicated side-panel/mobile detail routes, contextual management menus, descriptions and dated notes remain outstanding. Lint, production build and the complete local API/browser/standalone suite pass. Fixed rapid URL-filter updates overwriting newer query state during browser verification. Preserve this scope distinction when resuming.


### Landing page checkpoint (2026-12-30)

Added the missing home index route with a welcoming hero, Get started/Sign in actions, clearly labeled sample inventory preview, benefit summaries, account invitation and footer. Shared shell owns account dialog state and subscribes to auth changes; signed-in home visits redirect to inventory. Anonymous navigation hides inventory links. Fixed login/signup dialog switching after lifting state. Added accessible input names and pending/duplicate-submit protection.

Lint and production build pass. Browser suite now exercises home content, signup opening/cancellation and 390px overflow before existing account/inventory workflows. The full local API/browser/standalone suite passes, including the new landing checks. Dedicated screenshot review and broader landing-specific redirect coverage remain follow-up validation; documentation features and detail panels remain outstanding.
