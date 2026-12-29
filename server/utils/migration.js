const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { normalizeQuantity, normalizeUnit, stockTotals } = require('./quantities');

const collections = ['users', 'categories', 'items', 'locations', 'notes'];
const has = (record, key) => Object.hasOwn(record, key);
const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
const sorted = values => [...values].sort();
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}
function fingerprint(snapshot) {
  const copy = structuredClone(snapshot);
  for (const key of collections) copy[key].sort((a, b) => a._id.localeCompare(b._id));
  return createHash('sha256').update(JSON.stringify(stable(copy))).digest('hex');
}

// Plain, complete snapshots only. This module never opens a database connection.
function reportMigration(snapshot, decisions = {}) {
  if (snapshot?.formatVersion !== 1) throw new Error('Expected snapshot formatVersion 1.');
  if (!decisions || typeof decisions !== 'object' || Array.isArray(decisions)) throw new Error('Quantity decisions must be an object keyed by item ID.');
  const maps = {};
  for (const key of collections) {
    if (!Array.isArray(snapshot[key])) throw new Error(`Snapshot requires ${key}.`);
    maps[key] = new Map();
    for (const record of snapshot[key]) {
      if (!record || !validId(record._id) || maps[key].has(record._id)) throw new Error(`Invalid or duplicate ID in ${key}.`);
      maps[key].set(record._id, record);
    }
  }
  const issues = [], changes = [];
  function issue(code, collection, id, field, severity = 'error') {
    issues.push({ code, collection, id, field, severity });
  }
  function refs(record, collection, field, target, owner = record.primary_user) {
    const values = has(record, field) ? record[field] : [];
    if (!Array.isArray(values)) { issue('INVALID_ARRAY', collection, record._id, field); return []; }
    if (new Set(values).size !== values.length) issue('DUPLICATE_REFERENCE', collection, record._id, field, field === 'category_ids' ? 'error' : 'warning');
    for (const id of values) {
      const referenced = maps[target].get(id);
      if (!referenced) issue('MISSING_REFERENCE', collection, record._id, field);
      else if (target !== 'users' && referenced.primary_user !== owner) issue('CROSS_OWNER_REFERENCE', collection, record._id, field);
    }
    return sorted(new Set(values));
  }
  for (const key of collections) for (const record of snapshot[key]) {
    if (has(record, '__v') && (!Number.isSafeInteger(record.__v) || record.__v < 0 || record.__v >= Number.MAX_SAFE_INTEGER)) issue('INVALID_VERSION', key, record._id, '__v');
    if (key === 'users') {
      refs(record, key, 'items', 'items', record._id);
      refs(record, key, 'categories', 'categories', record._id);
      continue;
    }
    if (!maps.users.has(record.primary_user)) issue('MISSING_OWNER', key, record._id, 'primary_user');
    if (has(record, 'date_created') && (typeof record.date_created !== 'string' || !Number.isFinite(Date.parse(record.date_created)) || new Date(record.date_created).toISOString() !== record.date_created)) issue('INVALID_DATE', key, record._id, 'date_created');
    if (typeof record.title !== 'string' || !record.title.trim()) issue('INVALID_TITLE', key, record._id, 'title');
    refs(record, key, 'notes', 'notes');
    const shared = refs(record, key, 'shared_users', 'users');
    if (shared.length) issue('LEGACY_SHARING_REQUIRES_REVIEW', key, record._id, 'shared_users');
    if (record.location != null) {
      const location = maps.locations.get(record.location);
      if (!location) issue(maps.categories.has(record.location) ? 'CATEGORY_AS_LOCATION' : 'MISSING_LOCATION', key, record._id, 'location');
      else if (location.primary_user !== record.primary_user) issue('CROSS_OWNER_LOCATION', key, record._id, 'location');
    }
    if (key === 'items') refs(record, key, 'related_items', 'items');
    if (key === 'locations') refs(record, key, 'related_locations', 'locations');
    if (key === 'notes' && typeof record.text !== 'string') issue('INVALID_NOTE', key, record._id, 'text');
  }

  const parents = new Map(), memberships = new Map();
  for (const category of snapshot.categories) {
    for (const child of refs(category, 'categories', 'subcategory', 'categories')) {
      if (!parents.has(child)) parents.set(child, new Set());
      parents.get(child).add(category._id);
    }
    for (const item of refs(category, 'categories', 'items', 'items')) {
      if (!memberships.has(item)) memberships.set(item, new Set());
      memberships.get(item).add(category._id);
    }
    if (has(category, 'grants') && !Array.isArray(category.grants)) issue('INVALID_GRANTS', 'categories', category._id, 'grants');
    else {
      const seen = new Set();
      for (const grant of category.grants ?? []) {
        if (!grant || !maps.users.has(grant.user_id) || !['viewer', 'editor'].includes(grant.role) || seen.has(grant.user_id)) issue('INVALID_GRANT', 'categories', category._id, 'grants');
        seen.add(grant?.user_id);
      }
      if (!has(category, 'parent_category') && category.grants?.length) issue('LEGACY_GRANTS_REQUIRE_REVIEW', 'categories', category._id, 'grants');
    }
  }
  const effectiveParents = new Map();
  for (const category of snapshot.categories) {
    const candidates = sorted(parents.get(category._id) || []);
    if (candidates.length > 1) issue('MULTIPLE_PARENTS', 'categories', category._id, 'subcategory');
    const parent = has(category, 'parent_category') ? category.parent_category : candidates[0] ?? null;
    effectiveParents.set(category._id, parent);
    if (parent !== null) {
      const record = maps.categories.get(parent);
      if (!record || record.primary_user !== category.primary_user) issue('INVALID_PARENT', 'categories', category._id, 'parent_category');
    }
    // Once canonical, legacy arrays are historical and are not reapplied.
    if (!has(category, 'parent_category')) changes.push({ collection: 'categories', id: category._id, set: { parent_category: parent, __v: (category.__v ?? 0) + 1 } });
  }
  for (const category of snapshot.categories) {
    const seen = new Set();
    let id = category._id;
    while (id != null && effectiveParents.has(id)) {
      if (seen.has(id)) { issue('CATEGORY_CYCLE', 'categories', category._id, 'parent_category'); break; }
      seen.add(id); id = effectiveParents.get(id);
    }
  }
  for (const id of Object.keys(decisions)) {
    if (!maps.items.has(id) || has(maps.items.get(id), 'stock_entries')) issue('UNUSED_QUANTITY_DECISION', 'items', id, 'quantity');
    if (!decisions[id] || typeof decisions[id] !== 'object' || Array.isArray(decisions[id])) issue('INVALID_QUANTITY_DECISION', 'items', id, 'quantity');
  }
  for (const item of snapshot.items) {
    const canonical = has(item, 'category_ids'), stock = has(item, 'stock_entries');
    if (canonical !== stock) { issue('PARTIAL_CANONICAL_ITEM', 'items', item._id, 'category_ids/stock_entries'); continue; }
    if (canonical) {
      refs(item, 'items', 'category_ids', 'categories');
      if (!Array.isArray(item.stock_entries)) { issue('INVALID_STOCK', 'items', item._id, 'stock_entries'); continue; }
      const seen = new Set();
      for (const entry of item.stock_entries) {
        try {
          if (!entry || !validId(entry._id) || seen.has(entry._id)) throw new Error();
          seen.add(entry._id);
          if (normalizeQuantity(entry.quantity) !== entry.quantity || normalizeUnit(entry.unit) !== (entry.unit ?? null)) throw new Error();
          if (entry.location != null && maps.locations.get(entry.location)?.primary_user !== item.primary_user) throw new Error();
        } catch { issue('INVALID_STOCK_ENTRY', 'items', item._id, 'stock_entries'); }
      }
      continue;
    }
    let quantity;
    const decision = decisions[item._id];
    try {
      if (decision) {
        if (typeof decision.reason !== 'string' || !decision.reason.trim()) throw new Error();
        quantity = normalizeQuantity(decision.quantity);
        issue('REVIEWED_QUANTITY', 'items', item._id, 'quantity', 'warning');
      } else {
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 0 || Object.is(item.quantity, -0)) throw new Error();
        quantity = normalizeQuantity(String(item.quantity));
      }
    } catch { issue('QUANTITY_REQUIRES_REVIEW', 'items', item._id, 'quantity'); continue; }
    changes.push({ collection: 'items', id: item._id, set: {
      category_ids: sorted(memberships.get(item._id) || []),
      // Embedded IDs are scoped to their item; reusing its ID is deterministic.
      stock_entries: [{ _id: item._id, quantity, unit: null, location: item.location ?? null }],
      __v: (item.__v ?? 0) + 1,
    } });
  }
  issues.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  changes.sort((a, b) => `${a.collection}/${a.id}`.localeCompare(`${b.collection}/${b.id}`));
  const ready = !issues.some(issue => issue.severity === 'error');
  return { formatVersion: 1, sourceFingerprint: fingerprint(snapshot), ready, counts: Object.fromEntries(collections.map(key => [key, snapshot[key].length])), issues,
    quantityDecisions: stable(decisions), changes: ready ? changes : [], proposedChangeCount: changes.length };
}

function applyToCopy(snapshot, report) {
  if (!report.ready || fingerprint(snapshot) !== report.sourceFingerprint ||
      !isDeepStrictEqual(reportMigration(snapshot, report.quantityDecisions), report)) throw new Error('Blocked, modified, or stale migration report.');
  const copy = structuredClone(snapshot);
  for (const change of report.changes) Object.assign(copy[change.collection].find(record => record._id === change.id), structuredClone(change.set));
  const validation = reportMigration(copy);
  if (!validation.ready || validation.changes.length) throw new Error('Post-migration validation failed.');
  return { snapshot: copy, journal: { sourceFingerprint: report.sourceFingerprint, resultFingerprint: fingerprint(copy), before: structuredClone(snapshot) } };
}

function rollbackCopy(snapshot, journal) {
  if (fingerprint(snapshot) !== journal.resultFingerprint || fingerprint(journal.before) !== journal.sourceFingerprint) {
    throw new Error('Rollback refused: snapshot or journal changed; reconcile subsequent edits.');
  }
  return structuredClone(journal.before);
}

function totalsByOwner(snapshot) {
  return Object.fromEntries(sorted(snapshot.users.map(user => user._id)).map(id => [id,
    stockTotals(snapshot.items.filter(item => item.primary_user === id)).sort((a, b) => String(a.unit).localeCompare(String(b.unit))),
  ]));
}
module.exports = { reportMigration, applyToCopy, rollbackCopy, fingerprint, totalsByOwner, collections };
