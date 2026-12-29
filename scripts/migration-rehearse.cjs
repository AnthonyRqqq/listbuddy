const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const mongoose = require('../server/node_modules/mongoose');
const { reportMigration, applyToCopy, rollbackCopy, fingerprint, totalsByOwner, collections } = require('../server/utils/migration');
const { quantityString } = require('../server/utils/quantities');
process.env.MONGOMS_DOWNLOAD_DIR = path.join(__dirname, '../node_modules/.cache/mongodb-binaries');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const idFields = new Set(['_id', 'primary_user', 'parent_category', 'location', 'user_id']);
const idArrays = new Set(['items', 'categories', 'subcategory', 'category_ids', 'related_items', 'related_locations', 'notes', 'shared_users']);
function toBson(value, key, inStock = false) {
  if (value == null) return value;
  if (idFields.has(key)) return new mongoose.Types.ObjectId(value);
  if (idArrays.has(key)) return value.map(id => new mongoose.Types.ObjectId(id));
  if (key === 'date_created') return new Date(value);
  if (key === 'quantity' && inStock) return mongoose.Types.Decimal128.fromString(value);
  if (Array.isArray(value)) return value.map(entry => toBson(entry, '', key === 'stock_entries'));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([field, entry]) => [field, toBson(entry, field, inStock)]));
  return value;
}
function fromBson(value) {
  if (value?._bsontype === 'ObjectId') return value.toHexString();
  if (value?._bsontype === 'Decimal128') return quantityString(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(fromBson);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, fromBson(entry)]));
  return value;
}

async function run() {
  const { snapshot: source, decisions } = require('./migration-input.cjs')('migration:rehearse');
  const report = reportMigration(source, decisions);
  if (!report.ready) throw new Error('Report has unresolved errors. Run migration:report first.');
  const planned = applyToCopy(source, report);
  let replica, session;
  try {
    // No supplied URI, existing database, dotenv configuration, or application server.
    replica = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger', spawn: { windowsHide: true } } });
    await mongoose.connect(replica.getUri(), { dbName: `listbuddy_rehearsal_${randomUUID().replaceAll('-', '')}`, autoCreate: false, autoIndex: false });
    const db = mongoose.connection.db;
    assert.deepEqual(await db.listCollections().toArray(), []);
    for (const key of collections) {
      await db.createCollection(key);
      if (source[key].length) await db.collection(key).insertMany(source[key].map(record => toBson(record)));
    }
    async function readSnapshot(activeSession) {
      const snapshot = { formatVersion: 1 };
      for (const key of collections) snapshot[key] = fromBson(await db.collection(key).find({}, { session: activeSession }).toArray());
      return snapshot;
    }
    assert.equal(fingerprint(await readSnapshot()), fingerprint(source), 'Source must survive BSON round-trip without changes');
    session = await mongoose.startSession();
    async function apply(failAfterWrite = false) {
      await session.withTransaction(async () => {
        const current = await readSnapshot(session);
        applyToCopy(current, report); // Reject stale source or altered plan before writes.
        for (const change of report.changes) {
          const result = await db.collection(change.collection).updateOne({ _id: new mongoose.Types.ObjectId(change.id) }, { $set: toBson(change.set) }, { session });
          assert.equal(result.matchedCount, 1);
          if (failAfterWrite) throw new Error('Injected rehearsal failure');
        }
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    }
    if (report.changes.length) {
      await assert.rejects(apply(true), /Injected rehearsal failure/);
      assert.equal(fingerprint(await readSnapshot()), fingerprint(source), 'Failed transaction must preserve every source record');
    }
    await apply();
    const stored = await readSnapshot();
    assert.equal(fingerprint(stored), fingerprint(planned.snapshot));
    assert.deepEqual(totalsByOwner(stored), totalsByOwner(planned.snapshot));
    const secondReport = reportMigration(stored);
    assert.equal(secondReport.ready, true);
    assert.deepEqual(secondReport.changes, []);
    assert.equal(fingerprint(applyToCopy(stored, secondReport).snapshot), fingerprint(stored));
    // Exercise real schema validation and the owner GraphQL view after persistence.
    const models = require('../server/models');
    for (const Model of [models.Category, models.Item, models.Location, models.Note]) {
      for (const document of await Model.find()) await document.validate();
    }
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const { ApolloServer } = require('../server/node_modules/@apollo/server');
    const api = new ApolloServer(require('../server/schemas'));
    try {
      for (const user of source.users) {
        const response = await api.executeOperation({ query: '{ myInventory { categories { _id parent_category_id } items { _id category_ids stock_entries { quantity location_id unit } } totals { quantity unit } legacy_item_count legacy_category_count } }' }, { contextValue: { userId: user._id } });
        const result = response.body.singleResult;
        assert.equal(result.errors, undefined, JSON.stringify(result.errors));
        const view = result.data.myInventory;
        assert.equal(view.legacy_item_count, 0); assert.equal(view.legacy_category_count, 0);
        assert.equal(view.items.length, source.items.filter(item => item.primary_user === user._id).length);
        assert.equal(view.categories.length, source.categories.filter(category => category.primary_user === user._id).length);
        assert.deepEqual(view.totals.map(total => ({ ...total })).sort((a, b) => String(a.unit).localeCompare(String(b.unit))), totalsByOwner(stored)[user._id]);
      }
    } finally { await api.stop(); }
    // A post-migration edit must prevent rollback, even if it is not a stock edit.
    if (source.items.length) {
      const item = source.items[0];
      await db.collection('items').updateOne({ _id: new mongoose.Types.ObjectId(item._id) }, { $set: { title: item.title + ' edited' } });
      if (report.changes.length) assert.throws(() => applyToCopy(stored, report), /stale/);
      const changed = await readSnapshot();
      assert.throws(() => rollbackCopy(changed, planned.journal), /Rollback refused/);
      await db.collection('items').updateOne({ _id: new mongoose.Types.ObjectId(item._id) }, { $set: { title: item.title } });
    }
    await session.withTransaction(async () => {
      const restored = rollbackCopy(await readSnapshot(session), planned.journal);
      for (const change of report.changes) {
        const before = restored[change.collection].find(record => record._id === change.id);
        await db.collection(change.collection).replaceOne({ _id: new mongoose.Types.ObjectId(change.id) }, toBson(before), { session });
      }
    });
    assert.equal(fingerprint(await readSnapshot()), fingerprint(source), 'Rollback must restore every original field and version');
    console.log(JSON.stringify({ passed: true, records: report.counts, migrated: report.changes.length, checks: ['BSON persistence', 'transaction abort', 'exact totals', 'idempotence', 'model validation', 'owner GraphQL snapshots', 'stale-source rejection', 'post-edit rollback refusal', 'exact rollback'] }, null, 2));
  } finally {
    if (session) await session.endSession();
    await mongoose.disconnect();
    if (replica) await replica.stop();
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
