const { test } = require('node:test');
const assert = require('node:assert/strict');
const { User, Item, Category } = require('../models');
const resolvers = require('../schemas/resolvers');

test('legacy read entry points reject anonymous requests', async () => {
  for (const name of ['userById', 'itemById', 'categoryById', 'allCategories']) {
    await assert.rejects(resolvers.Query[name](null, { id: 'target', user_id: 'target' }, {}), /authenticate/);
  }
});

test('legacy reads reject forged identities and unavailable records before fetching data', async t => {
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(Item, 'exists', async filter => { assert.equal(filter.primary_user, 'owner'); return null; });
  t.mock.method(Category, 'exists', async filter => { assert.equal(filter.primary_user, 'owner'); return null; });
  for (const name of ['userById', 'itemById', 'categoryById', 'allCategories']) {
    await assert.rejects(resolvers.Query[name](null, { id: 'other', user_id: 'other' }, { userId: 'owner' }), /not found or unavailable/);
  }
});
