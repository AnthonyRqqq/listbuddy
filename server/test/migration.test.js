const { test } = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('../fixtures/migration');
const { id } = fixture;
const { reportMigration, applyToCopy, rollbackCopy, fingerprint, totalsByOwner } = require('../utils/migration');

test('migration is deterministic, preserves legacy data, deduplicates membership and is idempotent', () => {
  const source = fixture(), before = structuredClone(source);
  const report = reportMigration(source);
  assert.equal(report.ready, true);
  assert.equal(report.changes.length, 4);
  assert.ok(report.issues.some(issue => issue.code === 'DUPLICATE_REFERENCE'));
  const reordered = structuredClone(source);
  reordered.categories.reverse(); reordered.items.reverse();
  assert.deepEqual(reportMigration(reordered), report);
  const { snapshot, journal } = applyToCopy(source, report);
  assert.deepEqual(source, before);
  assert.deepEqual(snapshot.items[0].category_ids, [id(10), id(11)]);
  assert.equal(snapshot.categories[1].parent_category, id(10));
  assert.deepEqual(snapshot.items[1].category_ids, []);
  assert.equal(snapshot.items[1].stock_entries[0].quantity, '0');
  assert.deepEqual(totalsByOwner(snapshot), {
    [id(1)]: [{ unit: null, quantity: '24' }],
    [id(2)]: [{ unit: 'boxes', quantity: '9007199254740993.125' }, { unit: 'kg', quantity: '0.3' }],
  });
  assert.deepEqual(snapshot.items[2], source.items[2]);
  assert.deepEqual(snapshot.categories[2], source.categories[2]);
  for (const key of ['users', 'locations', 'notes']) assert.deepEqual(snapshot[key], source[key]);
  assert.equal(snapshot.items[0].quantity, 24);
  assert.deepEqual(snapshot.items[0].notes, source.items[0].notes);
  assert.deepEqual(reportMigration(snapshot).changes, []);
  assert.deepEqual(applyToCopy(snapshot, reportMigration(snapshot)).snapshot, snapshot);
  assert.deepEqual(rollbackCopy(snapshot, journal), source);
  snapshot.items[0].title = 'Edited after migration';
  assert.throws(() => rollbackCopy(snapshot, journal), /Rollback refused/);
});

test('migration blocks ambiguous and malformed source data without offering partial writes', () => {
  const cases = [
    ['MISSING_OWNER', s => delete s.items[0].primary_user],
    ['CATEGORY_AS_LOCATION', s => { s.items[0].location = id(10); }],
    ['MISSING_LOCATION', s => { s.items[0].location = id(99); }],
    ['MULTIPLE_PARENTS', s => { s.categories.push({ ...s.categories[0], _id: id(13) }); }],
    ['CATEGORY_CYCLE', s => { s.categories[1].subcategory = [id(10)]; }],
    ['MISSING_REFERENCE', s => { s.categories[0].items = [id(99)]; }],
    ['CROSS_OWNER_REFERENCE', s => { s.items[0].primary_user = id(2); }],
    ['LEGACY_SHARING_REQUIRES_REVIEW', s => { s.categories[0].shared_users = [id(1)]; }],
    ['LEGACY_GRANTS_REQUIRE_REVIEW', s => { s.categories[0].grants = [{ user_id: id(1), role: 'viewer' }]; }],
    ['PARTIAL_CANONICAL_ITEM', s => { s.items[0].category_ids = []; }],
    ['INVALID_ARRAY', s => { s.categories[0].items = 'wrong'; }],
    ['INVALID_VERSION', s => { s.items[0].__v = -1; }],
    ['INVALID_ARRAY', s => { s.items[2].category_ids = null; }],
    ['DUPLICATE_REFERENCE', s => { s.items[2].category_ids = [id(12), id(12)]; }],
    ['INVALID_STOCK_ENTRY', s => { s.items[2].stock_entries[0].quantity = 'NaN'; }],
    ['INVALID_GRANTS', s => { s.categories[2].grants = null; }],
    ['INVALID_DATE', s => { s.items[0].date_created = 'yesterday'; }],
  ];
  for (const [code, mutate] of cases) {
    const source = fixture(); mutate(source);
    const report = reportMigration(source);
    assert.equal(report.ready, false, code);
    assert.ok(report.issues.some(issue => issue.code === code), code);
    assert.deepEqual(report.changes, []);
    assert.throws(() => applyToCopy(source, report), /Blocked/);
  }
});

test('legacy decimal conversion requires an explicit reasoned decision and preserves exact strings', () => {
  for (const quantity of [0.1, 1e-7, -1, Number.MAX_SAFE_INTEGER + 1, '0.1', null]) {
    const source = fixture(); source.items[0].quantity = quantity;
    assert.equal(reportMigration(source).ready, false);
  }
  const source = fixture(); source.items[0].quantity = 0.1;
  const decisions = { [id(20)]: { quantity: '0.100', reason: 'Reviewed original decimal intent in synthetic fixture.' } };
  const report = reportMigration(source, decisions);
  assert.equal(report.ready, true);
  const { snapshot } = applyToCopy(source, report);
  assert.equal(snapshot.items[0].stock_entries[0].quantity, '0.1');
  assert.equal(snapshot.items[0].quantity, 0.1);
  assert.equal(reportMigration(source, { [id(20)]: { quantity: '0.1', reason: '' } }).ready, false);
  assert.equal(reportMigration(source, { [id(99)]: decisions[id(20)] }).ready, false);
});

test('migration refuses stale or edited reports and leaves canonical stock unchanged', () => {
  const source = fixture(), report = reportMigration(source);
  const tampered = structuredClone(report); tampered.changes[0].set.parent_category = id(99);
  assert.throws(() => applyToCopy(source, tampered), /modified/);
  source.items[0].quantity = 25;
  assert.notEqual(fingerprint(source), report.sourceFingerprint);
  assert.throws(() => applyToCopy(source, report), /stale/);
  const { snapshot } = applyToCopy(source, reportMigration(source));
  snapshot.items[0].stock_entries[0].quantity = '0.1234567890123456789012345678';
  assert.deepEqual(applyToCopy(snapshot, reportMigration(snapshot)).snapshot, snapshot);
  snapshot.items[0].stock_entries[0].location = id(99);
  assert.equal(reportMigration(snapshot).ready, false);
  assert.throws(() => reportMigration({ formatVersion: 1 }), /requires users/);
  source.items.push(source.items[0]);
  assert.throws(() => reportMigration(source), /duplicate ID/);
});

test('report CLI reads explicit files without modifying them and distinguishes blocked and invalid input', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const directory = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'listbuddy-report-test-'));
  const file = path.join(directory, 'snapshot.json');
  const decisionsFile = path.join(directory, 'decisions.json');
  const command = path.resolve(__dirname, '../../scripts/migration-report.cjs');
  const run = args => spawnSync(process.execPath, [command, ...args], { encoding: 'utf8', windowsHide: true });
  try {
    assert.equal(run([]).status, 1);
    assert.equal(run(['--demo', '--input', file]).status, 1);
    const snapshot = fixture(); snapshot.items[0].quantity = 0.1;
    const text = JSON.stringify(snapshot);
    fs.writeFileSync(file, text);
    const blocked = run(['--input', file]);
    assert.equal(blocked.status, 2);
    assert.equal(JSON.parse(blocked.stdout).ready, false);
    fs.writeFileSync(decisionsFile, JSON.stringify({ [id(20)]: { quantity: '0.1', reason: 'Synthetic fixture review.' } }));
    const accepted = run(['--input', file, '--decisions', decisionsFile]);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.equal(JSON.parse(accepted.stdout).ready, true);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  } finally {
    // Only the two files and empty directory created by this test are removed.
    for (const created of [file, decisionsFile]) if (fs.existsSync(created)) fs.unlinkSync(created);
    fs.rmdirSync(directory);
  }
});
