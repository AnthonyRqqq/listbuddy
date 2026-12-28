const { test } = require('node:test');
const assert = require('node:assert/strict');
const { User, Item } = require('../models');
const { ownedLinks } = require('../utils/legacyAccess');
test('nested populated relationships are queried again with authenticated ownership', async t => {
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(Item, 'find', async filter => {
    assert.deepEqual(filter, { _id: { $in: ['mine', 'foreign'] }, primary_user: 'owner' });
    return [{ _id: 'mine' }];
  });
  const resolve = ownedLinks(Item, 'items');
  const record = { items: [{ _id: 'mine' }, { _id: 'foreign', title: 'Private' }] };
  assert.deepEqual(await resolve(record, {}, { userId: 'owner' }), [{ _id: 'mine' }]);
  assert.deepEqual(await resolve(record, {}, {}), []);
});
