const { test } = require('node:test');
const assert = require('node:assert/strict');
const { categoryRole, itemRole } = require('../utils/sharing');

test('roles inherit, strengthen and fail closed on malformed ancestry', () => {
  const root = { _id: 'root', primary_user: 'owner', parent_category: null, grants: [{ user_id: 'reader', role: 'viewer' }] };
  const child = { _id: 'child', primary_user: 'owner', parent_category: 'root', grants: [{ user_id: 'reader', role: 'editor' }] };
  const leaf = { _id: 'leaf', primary_user: 'owner', parent_category: 'child' };
  const byId = new Map([root, child, leaf].map(category => [category._id, category]));
  assert.equal(categoryRole(root, 'reader', byId), 'viewer');
  assert.equal(categoryRole(leaf, 'reader', byId), 'editor');
  assert.equal(categoryRole(leaf, 'owner', byId), 'owner');
  child.grants = [];
  assert.equal(categoryRole(leaf, 'reader', byId), 'viewer');
  root.grants = [];
  assert.equal(categoryRole(leaf, 'reader', byId), null);
  child.grants = [{ user_id: 'reader', role: 'editor' }];
  root.parent_category = 'leaf';
  assert.equal(categoryRole(leaf, 'reader', byId), null);
  root.parent_category = 'missing';
  assert.equal(categoryRole(leaf, 'reader', byId), null);
  root.parent_category = null;
  root.primary_user = 'foreign';
  assert.equal(categoryRole(leaf, 'reader', byId), null);
});

test('item access takes the strongest valid membership and preserves alternate paths', () => {
  const item = { primary_user: 'owner', category_ids: ['a', 'b', 'foreign'], stock_entries: [] };
  const state = { byId: new Map([
    ['a', { primary_user: 'owner' }], ['b', { primary_user: 'owner' }], ['foreign', { primary_user: 'other' }],
  ]), roles: new Map([['a', 'viewer'], ['b', 'editor'], ['foreign', 'owner']]) };
  assert.equal(itemRole(item, 'reader', state), 'editor');
  state.roles.delete('b');
  assert.equal(itemRole(item, 'reader', state), 'viewer');
  state.roles.delete('a');
  assert.equal(itemRole(item, 'reader', state), null);
  assert.equal(itemRole(item, 'owner', state), 'owner');
});
