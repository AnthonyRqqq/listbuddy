const { test } = require('node:test');
const assert = require('node:assert/strict');
test('client filters descendants and locations with exact deduplicated totals', async () => {
  const { filteredInventory } = await import('../../client/src/lib/inventoryView.js');
  const categories = [{ _id: 'root' }, { _id: 'child', parent_category_id: 'root' }];
  const item = { _id: 'one', title: 'Flour', category_ids: ['child'], stock_entries: [
    { quantity: '0.1', unit: 'kg', location_id: 'a' }, { quantity: '0.2', unit: 'kg', location_id: 'b' },
    { quantity: '9007199254740993.125', unit: null, location_id: null },
  ] };
  const empty = { _id: 'two', title: 'Empty', category_ids: [], stock_entries: [] };
  const result = filteredInventory([item, item, empty], categories, { category: 'root', search: ' FLO ' });
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.totals, [{ unit: 'kg', quantity: '0.3' }, { unit: null, quantity: '9007199254740993.125' }]);
  assert.deepEqual(filteredInventory([item], categories, { location: 'a' }).totals, [{ unit: 'kg', quantity: '0.1' }]);
  assert.deepEqual(filteredInventory([item], categories, { location: 'unspecified' }).totals, [{ unit: null, quantity: '9007199254740993.125' }]);
  assert.deepEqual(filteredInventory([item, empty], categories, { category: 'unassigned' }).items, [empty]);
  assert.equal(filteredInventory([empty], categories, { location: 'a' }).items.length, 0);
});
