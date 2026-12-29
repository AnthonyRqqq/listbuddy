# Inventory migration report and rehearsal

The tooling reads an explicitly supplied JSON snapshot or built-in synthetic fixtures. It does not export, inspect, or migrate the configured inventory database. Preserved-data access remains a separately authorized phase. There is no live apply command.

## Commands

Run from the repository root (use `npm.cmd` on PowerShell if needed):

```sh
npm run migration:report -- --demo
npm run migration:rehearse -- --demo
node scripts/migration-report.cjs --input approved-snapshot.json
node scripts/migration-report.cjs --input approved-snapshot.json --decisions reviewed-quantities.json
npm run migration:rehearse -- --input approved-snapshot.json --decisions reviewed-quantities.json
```

The reporter prints JSON to stdout without writing files. Use the direct `node` command when redirecting JSON to a file, since npm also prints script banners. Exit status is 0 for a report with no blocking errors, 2 for unresolved records, and 1 for invalid input or execution failure. Warnings still require review. The rehearsal exits nonzero on any failed check.

The rehearsal creates its own random database inside a temporary MongoDB replica set, imports only the supplied copy, and stops/removes that server in `finally`. It accepts no URI or target database, ignores `MONGO_URI` and `.env`, and never starts the application HTTP server. Its first run may download a MongoDB binary into `node_modules/.cache/mongodb-binaries`. A hard process interruption can leave a temporary process/directory requiring operator cleanup.

## Snapshot format, version 1

Supply a complete inventory graph for the selected scope, including referenced owners, share recipients, notes and locations. Missing collections are errors; missing referenced records block conversion. The format is plain JSON, not MongoDB Extended JSON:

```json
{
  "formatVersion": 1,
  "users": [],
  "categories": [],
  "items": [],
  "locations": [],
  "notes": []
}
```

- IDs and references are lowercase 24-character hexadecimal strings. Each collection must have unique `_id` values.
- Users need `_id` and any existing inventory reference arrays. Exclude email addresses and password hashes from migration input; account credentials are not being migrated.
- Inventory records retain original fields, including `primary_user`, legacy arrays, quantity/location, notes, and `__v`. Preserve absent fields as absent; do not replace them with null or empty arrays.
- Dates, when present, use canonical UTC ISO strings, for example `2026-01-01T00:00:00.000Z`.
- Legacy `quantity` is its original JSON number. Existing canonical `stock_entries[].quantity` is a normalized plain decimal string serialized from Decimal128; existing entry IDs, locations and units must remain intact.
- Use a reviewed export/normalization process for an authorized restored copy. No exporter for live inventory is included. The JSON snapshot is a migration input, not a database backup: it does not preserve indexes, collection options, or account credentials.

See [the synthetic fixture](../server/fixtures/migration.js) for a complete example with two owners, nested lists, repeated memberships, zero stock, existing grants and canonical mixed-unit stock.

## Conversion rules

Legacy categories acquire one inferred `parent_category`; categories without an incoming child link become roots. Missing references, multiple parents, cycles, cross-owner edges and invalid owners block the entire plan. Legacy category item arrays become sorted, deduplicated item `category_ids`. Repeated legacy references produce warnings. Existing canonical relationships and stock are never overwritten. Partial canonical items require review.

Each legacy item receives one stock entry, including zero-quantity items. A valid same-owner location is retained; absent locations become null. A Category ID stored as a location is explicitly reported and never silently cleared. Legacy stock has no unit, so its unit is null. The new embedded entry ID equals its item ID, which is deterministic and unique within that item's stock array. Migrated records increment `__v`, invalidating old edit versions. All old fields and backlinks remain intact during the compatibility period.

Only nonnegative safe integer quantities convert automatically. Fractions, exponent-scale values, unsafe integers, strings, missing values and negatives require a reviewed decision. This avoids pretending that a stored binary number reveals the original decimal intent. Decisions are keyed by item ID and must include an exact supported decimal string and a nonblank reason:

```json
{
  "000000000000000000000014": {
    "quantity": "0.1",
    "reason": "Reviewed the original quantity against the approved source record."
  }
}
```

Decisions cannot change canonical stock and are included in the report for review. Relationship, ownership and sharing issues must be resolved explicitly in a reviewed copy before rerunning; there are no automatic repair switches. Legacy `shared_users` and grants on unmigrated categories block conversion because the tool cannot infer intended roles or the implications of activating inherited access. Valid existing canonical grants are retained.

## Evidence and limitations

Reports are deterministic for the same snapshot and decisions, independent of collection record order. They include counts, record/field issue codes, a source fingerprint and exact proposed fields. A blocking issue suppresses all executable changes. `applyToCopy` recomputes the report and rejects stale or modified plans. It never mutates its input. Re-reporting a migrated copy produces no new changes or stock entries.

The database rehearsal checks BSON round-trip fidelity, transaction abort after an injected write failure, complete persisted output, exact per-owner totals, unchanged canonical inventory, model validation, owner GraphQL snapshots, repeat-run idempotence and exact rollback. A journal stores the before-image and result fingerprint in memory. Rollback refuses any changed result, including a title edit; it never silently erases post-migration writes. The fixture exercises quantities beyond JavaScript's safe-integer range using canonical Decimal128 strings.

This is an offline, whole-snapshot rehearsal suitable for small inventories. It does not implement a live maintenance lock, scalable batches, durable journals, backup restoration, a reviewed exporter, or a production apply/rollback command. Future production tooling must validate the authorized database identity, pause all writers, persist protected before-images/checkpoints, verify exact source preconditions inside transactions, and rehearse interruption recovery before deployment. The fingerprint is a change detector, not proof of approval or snapshot completeness.

Before a preserved-data phase: authorize the source and scope, back up and restore into isolation, review every issue/decision and sharing consequence, run the rehearsal on that copy, compare counts/totals/access, and approve the concrete report. Follow [deployment and recovery procedures](DEPLOYMENT.md) before any eventual cutover.
