const assert = require('node:assert/strict');
const { User, Category, Item, Location } = require('../server/models');
const { signToken } = require('../server/utils/auth');

module.exports = async function sharingSmoke(url) {
  const owner = await User.create({ email: 'sharing-owner@example.com', password: 'test-password' });
  const editor = await User.create({ email: 'sharing-editor@example.com', password: 'test-password' });
  const viewer = await User.create({ email: 'sharing-viewer@example.com', password: 'test-password' });
  async function request(user, query, variables = {}) {
    return (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${signToken(user)}` }, body: JSON.stringify({ query, variables }) })).json();
  }
  async function success(user, query, variables) {
    const result = await request(user, query, variables);
    assert.equal(result.errors, undefined, JSON.stringify(result.errors));
    return result.data;
  }
  const root = await Category.create({ title: 'Shared root', primary_user: owner._id, parent_category: null });
  const child = await Category.create({ title: 'Shared child', primary_user: owner._id, parent_category: root._id });
  const hidden = await Category.create({ title: 'Secret category', primary_user: owner._id, parent_category: null });
  const location = await Location.create({ title: 'Visible shelf', primary_user: owner._id });
  await Location.create({ title: 'Secret shelf', primary_user: owner._id });
  const item = await Item.create({ title: 'Shared stock', primary_user: owner._id, category_ids: [child._id, hidden._id], stock_entries: [{ quantity: '0.3', unit: 'kg', location: location._id }] });
  await Item.create({ title: 'Secret stock', primary_user: owner._id, category_ids: [hidden._id], stock_entries: [] });
  const grant = 'mutation($id: ID!, $email: String!, $role: ShareRole!) { setCategoryShare(categoryId: $id, email: $email, role: $role) }';
  const revoke = 'mutation($id: ID!, $user: ID!) { removeCategoryShare(categoryId: $id, userId: $user) }';
  const snapshot = '{ sharedInventory { categories { _id title parent_category_id effective_role } items { _id title version category_ids effective_role stock_entries { quantity location_id } } locations { _id title } totals { quantity unit } } }';
  const update = 'mutation($id: ID!, $v: Int!, $input: ItemContentsInput!) { updateItemContents(id: $id, expected_version: $v, input: $input) { version } }';
  const membership = 'mutation($id: ID!, $category: ID!, $v: Int!, $linked: Boolean!) { setItemCategoryMembership(id: $id, categoryId: $category, expected_version: $v, linked: $linked) { version } }';
  assert.ok((await request(editor, grant, { id: root.id, email: viewer.email, role: 'editor' })).errors);
  await success(owner, grant, { id: root.id, email: editor.email, role: 'viewer' });
  await success(owner, grant, { id: child.id, email: editor.email, role: 'editor' });
  await success(owner, grant, { id: root.id, email: viewer.email, role: 'viewer' });
  let result = (await success(editor, snapshot)).sharedInventory;
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].category_ids, [child.id]);
  assert.equal(result.items[0].effective_role, 'editor');
  assert.deepEqual(result.locations.map(value => value.title), ['Visible shelf']);
  assert.ok(!JSON.stringify(result).includes('Secret'));
  const variables = { id: item.id, v: 0, input: { title: 'Edited stock', stock_entries: [{ quantity: '0.4', unit: 'kg', location_id: location.id }] } };
  assert.ok((await request(viewer, update, variables)).errors);
  await success(editor, update, variables);
  assert.deepEqual((await Item.findById(item._id)).category_ids.map(String), [child.id, hidden.id]);
  assert.equal((await request(editor, update, variables)).errors[0].extensions.code, 'CONFLICT');
  assert.ok((await request(editor, membership, { id: item.id, category: hidden.id, v: 1, linked: false })).errors);
  await success(owner, revoke, { id: root.id, user: editor.id });
  result = (await success(editor, snapshot)).sharedInventory;
  assert.equal(result.categories[0].parent_category_id, null);
  assert.equal(result.items[0].effective_role, 'editor');
  await success(owner, revoke, { id: child.id, user: editor.id });
  assert.deepEqual((await success(editor, snapshot)).sharedInventory.items, []);
  assert.ok((await request(editor, update, { ...variables, v: 1 })).errors);
  await success(owner, grant, { id: child.id, email: editor.email, role: 'editor' });
  await success(editor, membership, { id: item.id, category: child.id, v: 1, linked: false });
  assert.deepEqual((await Item.findById(item._id)).category_ids.map(String), [hidden.id]);
  assert.deepEqual((await success(editor, snapshot)).sharedInventory.items, []);
  assert.ok((await request(editor, '{ categoryShares(categoryId: "' + child.id + '") { email } }')).errors);
  console.log('PASS: inherited sharing, strongest role, hidden relationships/locations, editor CAS, revocation, and safe unlinking');
  return { owner, editor, viewer, root, child, hidden, item, location };
};
