# Inventory model: milestone 2

Status: canonical inventory, sharing, owner/editor/viewer UI, exact totals, location management, hierarchy moves, and guarded deletion are implemented. Inventory mutations now use per-owner transactions. Offline snapshot reporting and disposable database rehearsal are implemented; see MIGRATION.md. Production migration, dependency upgrades and operational release gates remain open. No migration has run against preserved inventory.

## Additive category and membership model

`Category.parent_category` is the canonical single parent. Undefined means legacy/unmigrated hierarchy; null explicitly marks a root. Document validation walks ancestors iteratively without a fixed depth limit, rejecting cycles (including preexisting ancestor cycles), missing ancestors, other-owner ancestors, and ancestors whose hierarchy has not been migrated. Canonical roots require an owner too.

`Item.category_ids` is the canonical membership list. Undefined means legacy membership; an empty list explicitly means unassigned. Document validation requires an owner, rejects duplicate IDs, and checks every category exists with that owner. Category-side legacy `items` and `subcategory` arrays are not synchronized or used to infer canonical relationships on reads.

GraphQL adds `Category.parent_category_id`, `child_categories`, `member_items`, and `Item.category_ids`. Children come from parent references; member items come from item category IDs, filtered by category owner. Legacy categories return null for canonical children; member items always query explicit canonical memberships (an empty result makes no claim about legacy `items`). Nullable parent IDs alone cannot distinguish roots from legacy records. Existing legacy GraphQL fields remain intact for the current client.

The generic `createRecord`, `updateRecord`, `deleteRecord`, and JSON scalar have been removed. Earlier lists use four typed compatibility operations: `createLegacyCategory(title)`, `createLegacyItem(title, quantity, category_id)`, `deleteLegacyCategory(id)`, and `deleteLegacyItem(id)`. Identity comes only from the verified session. Names must be nonblank; legacy quantities must be whole numbers from 0 through 2147483647. Decimal stock uses the canonical operations. No caller-selected table, owner, arbitrary field, or relationship instruction is accepted.

Compatibility creation updates the owner's account arrays and the selected owned legacy list atomically. Compatibility deletion rejects canonical or partially migrated records, nonempty lists, and cross-owner backlinks. Item deletion removes owned list/account/related-item backlinks; notes are retained. Empty list deletion cleans owned parent/account backlinks. Dangling legacy list contents conservatively block deletion pending migration review. Locations use only explicit canonical management operations. All compatibility writes use the same transaction protocol as inventory and sharing writes; model validation alone is not a concurrency guarantee.

`server/fixtures/inventory.js` creates three category levels and a stock item linked at both the root and leaf. The smoke runner reads both memberships through GraphQL and confirms exact, deduplicated mixed-unit totals. Backend tests also exercise 40 levels, invalid ancestors, duplicates, and legacy compatibility.

## Additive stock model

`Item.stock_entries` is an optional array of embedded entries with their own IDs, optional Location reference, required Decimal128 quantity, and optional unit. An absent array means a legacy item; an empty array means explicitly no stock entries. New stock documents require `primary_user`. Referenced locations must exist and have that same owner, checked during document validation/save. Locations may be reused across entries and items. Unspecified location and unit are represented by null.

Quantities enter model code as plain nonnegative decimal strings, never JavaScript numbers. Normalize leading/trailing zeros, allow at most 34 significant digits, at most 34 integer digits, and at most 28 decimal places. Reject negative values, exponent input, NaN/infinity, whitespace, and excess precision. Stored Decimal128 scientific notation is expanded when serializing. Totals use BigInt arithmetic and can exceed individual-entry precision without rounding.

Unit labels are trimmed and case-sensitive. Empty/whitespace labels become null. Totals group by the normalized unit, including a separate null group; there is no conversion. Aggregation deduplicates by item ID so category overlap does not multiply stock. Aggregating an unmigrated item raises an error rather than silently treating its stock as zero.

## GraphQL compatibility

The additive Item fields are `stock_entries: [StockEntry!]` and `stock_totals: [StockTotal!]`. Entry fields are `_id`, `location_id`, `quantity: String!`, and nullable `unit`. Totals contain `quantity: String!` and nullable `unit`. Both Item fields return null for legacy records. Explicitly empty stock returns empty arrays.

The legacy `quantity` and `location` fields remain unchanged for the existing UI. They are not synchronized with the new stock array and must not be used to summarize new stock documents. Typed legacy operations do not accept `stock_entries`; typed inventory operations below support the canonical model. Do not introduce raw/query updates to stock without equivalent validation and location-owner checks; document hooks do not protect raw MongoDB writes.

## Authenticated inventory operations

Requests use `Authorization: Bearer <token>`. Tokens are HS256, expire after two hours, and use the required private `JWT_SECRET` (at least 32 characters). Each inventory write also verifies the user still exists. Owner identity is never an input to typed mutations. The client now sends tokens for its existing operations. Invalid tokens are rejected in request context; anonymous signup/login remain available.

| Mutation | Input and behavior |
| --- | --- |
| `createInventoryCategory` | `input: {title, parent_category_id?}`. Omitted/null parent creates a canonical root; ancestors must be owned and migrated. |
| `createInventoryLocation` | `title: String!`. Creates a reusable location owned by the caller. |
| `createInventoryItem` | `input: {title, category_ids, stock_entries}`. Both arrays are required and may be empty. Categories must be unique, owned, and canonical. |
| `replaceInventoryItem` | `id`, `expected_version`, and the same complete item input. Replaces title, memberships, and stock on an owned canonical item. Legacy items require migration first. |

Each stock input has `quantity: String!`, optional `location_id`, and optional `unit`. Empty arrays explicitly remove memberships/stock; omitting arrays is rejected. Removing a membership retains the item and its remaining memberships. Replacement assigns fresh stock entry IDs; callers must refresh the returned item instead of preserving entry IDs across replacements.

`Item.version` exposes Mongoose's version counter. Replacement validates the proposed document and updates with an atomic `_id`/owner/version filter, incrementing the version. Stale writes return `CONFLICT`. The enclosing transaction also serializes reference checks with category/location deletion; no partial content or membership update commits on failure. External raw database writes remain outside these guarantees.

The original inventory mutations serve owners. Additional sharing operations below support editors without exposing hidden relationships. Legacy read/write entry points enforce verified ownership, nested relationship results are re-queried with ownership filters, and raw foreign membership/parent/location IDs are suppressed. Untyped legacy sharing lists do not authorize access. Generic record operations have been removed; explicit compatibility operations do not accept caller-selected tables, owners or relationship fields. This remains a development prototype pending the release checklist.

## Sharing and collaborator operations

Canonical categories hold explicit `grants` with unique recipients as maintained by the share API, each with role `viewer` or `editor`. The strongest direct/ancestor role wins; item access takes the strongest role through same-owner category memberships. Invalid ancestor chains fail closed for collaborators. Legacy inventory remains owner-only until reviewed migration. Mutation permissions are evaluated inside the owner's transaction after acquiring its write-conflict lock. An edit ordered before revocation may commit; an edit ordered after revocation is rejected.

- `setCategoryShare(categoryId, email, role)` and `removeCategoryShare(categoryId, userId)` require category ownership. Recipients must already be registered. Email matching uses the trimmed stored address; no emails are sent. Grant changes use category-version compare-and-set with bounded retries.
- `categoryShares(categoryId)` exposes direct recipient IDs/emails/roles only to the owner. A removed direct grant does not cancel inherited access.
- `sharedInventory` returns only other owners' accessible canonical categories/items, effective roles, filtered parent/membership IDs, deduplicated totals, and locations referenced by accessible stock. Private ancestor names, unrelated locations, legacy data, and grant recipient lists are absent.
- `updateItemContents(id, expected_version, input)` lets owners/editors change title and stock while preserving all memberships, including hidden ones. Editors may use only exposed locations belonging to the item owner. Version conflicts use `CONFLICT`.
- `setItemCategoryMembership(id, categoryId, linked, expected_version)` requires editor-or-owner access to both the item and category and enforces a common owner. It changes only that membership and retains the item. Removing the last access path removes the item from the collaborator's next snapshot.
- `renameInventoryLocation(id, expected_version, title)` requires location ownership and uses an atomic version check. It changes the reusable location title without changing any stock reference.

## Transaction-coordinated management

Every GraphQL inventory mutation, including typed legacy creation/deletion and sharing, runs in `inventoryTransaction`. Signup/login do not use this wrapper. The first transaction operation increments the inventory owner's `User.inventory_revision`, establishing a shared MongoDB write-conflict point. Editor operations resolve the immutable target owner before opening the transaction, then re-read the item and recheck permission inside it. Transactions use snapshot reads and majority writes; the driver retries transient conflicts.

The `sessionPlugin` is installed on all models before compilation. AsyncLocalStorage carries the session into queries, saves, and validation lookups; the session is cleared and ended afterwards. No parallel database operations run inside these mutation transactions. New bulk/raw/aggregate writers must explicitly participate rather than assuming the plugin covers them. Direct seed/admin/model writes outside the GraphQL boundary are not protected by this protocol.

- `moveInventoryCategory(id, parent_category_id, expected_version)` validates same-owner canonical ancestry and cycles inside the transaction. The UI excludes descendants as destinations and explains that inherited permissions change.
- `deleteInventoryCategory(id, expected_version)` requires a canonical empty category. Children, memberships, and unresolved legacy array references block deletion. Its grants disappear with it.
- `deleteInventoryLocation(id, expected_version)` rejects canonical stock and legacy location/related-location references before deletion.
- `deleteInventoryItem(id, expected_version)` requires ownership and canonical stock/membership arrays. It removes the item and stock, cleans owned category/user/related-item backlinks, and preserves notes as separate records. Malformed cross-owner legacy backlinks block deletion for migration review.

All management operations check the expected version. The UI requires an explicit permanent-deletion confirmation. MongoDB replica-set or sharded-cluster transaction support is required for inventory writes; standalone deployments receive `CONFIGURATION_ERROR` with no fallback. The local smoke runner tests both real transaction concurrency/rollback and standalone rejection.

Shared inventory uses dedicated view types rather than the legacy graph. Legacy `categoryById`/`itemById` remain owner-only; collaborators use `sharedInventory`. Mutation results for collaborator writes contain only ID/version. No permission grants are cached between requests. Snapshot loading currently scales with inventories owned by grantors, so pagination/query optimization remains future work.

## Owner inventory UI and snapshot

`myInventory` accepts no owner input, verifies the signed-in account, and queries categories/items/locations by that owner. Its dedicated view types expose only inventory fields, without nested account or sharing relationships. It returns canonical categories and items, reusable owned locations, exact inventory-wide totals, and counts of excluded legacy records. Both category IDs and stock arrays must exist for an item to be included; partial legacy records remain excluded rather than counted as zero. The query currently loads the whole owned inventory; pagination is future scaling work.

The default `/lists` screen uses this snapshot with no Apollo result caching, refetches after successful mutations, and remounts on token/view changes. Category filters include descendants, name search is case-insensitive, and location filters include an unspecified option. Inventory totals cover the whole snapshot. Separately labeled filtered totals count each matching item once and only stock at the selected location; item detail cards still show all stock. Browser-side filtered arithmetic uses BigInt coefficients, never floating-point quantities. Owners can create categories/locations/items, rename locations, and edit item title/memberships/stock. No unit conversion is performed.

On a conflict, the form retains the unsaved draft and blocks resubmission until the owner explicitly discards it and reloads the latest version (or cancels). Empty memberships keep the item accessible under Unassigned; empty stock remains explicit. Desktop and 390px mobile-width smoke checks cover creation, decimal totals, persistence, conflict recovery, unlinking, and empty stock.

`/legacy-lists` retains earlier forms and hides canonical categories using `Category.uses_inventory_model`. A notice links to it when the snapshot reports legacy records. Legacy quantities are excluded from canonical totals and no migration happens on read. `/lists?shared` shows collaborator inventory, effective roles, read-only viewer cards, editor content forms, and explicit membership controls. Owners manage direct shares from their category list. Revoked writes display an error while retaining the draft; refreshing removes inaccessible records. The same search/filter tools work in shared inventory.

## Follow-on work (milestones 3–5)

- Migrate legacy category/item arrays into the implemented canonical parent and membership fields after a reviewed report and rehearsal.
- Resolve server dependency advisories and complete deployment-specific release gates.
- Remove the earlier-list interface only after reviewed migration and compatibility verification.

## Migration requirements and implementation

1. Back up the selected database and verify restore procedures. Run a read-only inventory of schema versions, owner references, quantities, locations, category links, missing references, and duplicate memberships. No such inventory of real records has been performed yet.
2. Produce a report with proposed changes and unresolved records. Legacy items without valid owners, negative/nonfinite quantities, or incompatible relationships require resolution; do not guess owners or discard data.
3. Convert each valid legacy quantity into one decimal-string stock entry. Binary floating-point values already stored cannot regain lost precision; document the string conversion and flag suspicious values for review.
4. Preserve a location only if it refers to an actual Location belonging to the owner. The legacy UI sometimes stored a Category ID in `location`: report these, preserve category membership separately, and require explicit resolution before choosing an unspecified stock location.
5. Translate category child arrays into one parent per category. Report multiple parents and cycles rather than arbitrarily selecting a parent. Derive canonical item memberships from category item arrays, deduplicate, and reject cross-owner memberships for review.
6. Rehearse on a disposable copy; verify record counts, ownership, per-unit totals, references, and representative queries. Keep old fields during the compatibility period. Migration must be idempotent: never overwrite already-migrated stock or duplicate entries on rerun.
7. Apply only after the report is resolved, with writes paused or a documented concurrency strategy. Record migrated IDs/version and pre-change values. Rollback must restore those values without erasing stock edits made after migration; if writes resumed, reconcile rather than blindly restoring.

Document validation, verified identity, inherited access checks, and per-owner transactions protect the implemented API operations. The offline report and disposable rehearsal implement the conservative conversion checks above; see [MIGRATION.md](MIGRATION.md). Preserved-data inspection, live apply/rollback and operational release validation remain pending.
