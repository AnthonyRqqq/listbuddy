const assert = require('node:assert/strict');
const { signToken } = require('../server/utils/auth');
const { Item, User, Category } = require('../server/models');

module.exports = async function inventoryApiSmoke(url, user, otherUser) {
  const token = signToken(user);
  async function request(query, variables = {}, authorization = `Bearer ${token}`) {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(authorization ? { authorization } : {}) },
      body: JSON.stringify({ query, variables }),
    });
    return response.json();
  }
  async function success(query, variables) {
    const result = await request(query, variables);
    assert.equal(result.errors, undefined, JSON.stringify(result.errors));
    return result.data;
  }
  const categoryMutation = 'mutation($input: InventoryCategoryInput!) { createInventoryCategory(input: $input) { _id title parent_category_id } }';
  const categoryInput = { input: { title: ' API root ' } };
  for (const authorization of ['', 'Bearer malformed']) {
    const rejected = await request(categoryMutation, categoryInput, authorization);
    assert.equal(rejected.errors[0].extensions.code, 'UNAUTHENTICATED');
  }
  const deletedUser = await User.create({ email: 'deleted@example.com', password: 'test-password' });
  const deletedToken = signToken(deletedUser);
  await User.deleteOne({ _id: deletedUser._id });
  assert.equal((await request(categoryMutation, categoryInput, `Bearer ${deletedToken}`)).errors[0].extensions.code, 'UNAUTHENTICATED');
  const root = (await success(categoryMutation, categoryInput)).createInventoryCategory;
  assert.equal(root.title, 'API root');
  const child = (await success(categoryMutation, { input: { title: 'API child', parent_category_id: root._id } })).createInventoryCategory;
  assert.equal(child.parent_category_id, root._id);
  assert.ok((await request(categoryMutation, { input: { title: 'Wrong owner', parent_category_id: root._id } }, `Bearer ${signToken(otherUser)}`)).errors);
  const location = (await success('mutation { createInventoryLocation(title: "API shelf") { _id } }')).createInventoryLocation;
  const rename = 'mutation($id: ID!, $v: Int!) { renameInventoryLocation(id: $id, expected_version: $v, title: "Renamed API shelf") { _id title } }';
  assert.ok((await request(rename, { id: location._id, v: 0 }, `Bearer ${signToken(otherUser)}`)).errors);
  await success(rename, { id: location._id, v: 0 });
  assert.equal((await request(rename, { id: location._id, v: 0 })).errors[0].extensions.code, 'CONFLICT');
  const createItem = 'mutation($input: InventoryItemInput!) { createInventoryItem(input: $input) { _id version category_ids stock_entries { quantity unit location_id } stock_totals { quantity unit } } }';
  const input = {
    title: 'API stock', category_ids: [root._id, child._id],
    stock_entries: [{ location_id: location._id, quantity: '0.1', unit: 'kg' }, { quantity: '0.2', unit: ' kg ' }, { quantity: '0' }],
  };
  const item = (await success(createItem, { input })).createInventoryItem;
  assert.equal(item.version, 0);
  assert.deepEqual(item.stock_totals, [{ quantity: '0.3', unit: 'kg' }, { quantity: '0', unit: null }]);
  assert.equal(String((await Item.findById(item._id)).primary_user), user.id);
  for (const invalid of [
    { ...input, title: '  ' },
    { ...input, category_ids: [root._id, root._id] },
    { ...input, stock_entries: [{ quantity: '-1' }] },
    { ...input, stock_entries: [{ quantity: 0.1 }] },
    { ...input, primary_user: otherUser.id },
  ]) assert.ok((await request(createItem, { input: invalid })).errors);
  assert.ok((await request(createItem, { input }, `Bearer ${signToken(otherUser)}`)).errors);
  assert.ok((await request(createItem, { input: { ...input, category_ids: [] } }, `Bearer ${signToken(otherUser)}`)).errors);
  assert.ok((await request(createItem, { input: { ...input, stock_entries: [{ quantity: '1', location_id: root._id }] } })).errors);
  const legacyCategory = await Category.create({ title: 'Legacy API test', primary_user: user._id });
  assert.ok((await request(categoryMutation, { input: { title: 'Legacy child', parent_category_id: legacyCategory.id } })).errors);
  assert.ok((await request(createItem, { input: { ...input, category_ids: [legacyCategory.id] } })).errors);
  const reusable = (await success(createItem, { input: {
    title: 'Reusable location', category_ids: [], stock_entries: [{ location_id: location._id, quantity: '9007199254740993.125' }],
  } })).createInventoryItem;
  assert.equal(reusable.stock_entries[0].quantity, '9007199254740993.125');

  const replace = 'mutation($id: ID!, $version: Int!, $input: InventoryItemInput!) { replaceInventoryItem(id: $id, expected_version: $version, input: $input) { _id version category_ids stock_entries { quantity } } }';
  const unlinked = { ...input, category_ids: [child._id] };
  const variables = { id: item._id, version: 0, input: unlinked };
  assert.ok((await request(replace, variables, `Bearer ${signToken(otherUser)}`)).errors);
  const raced = await Promise.all([request(replace, variables), request(replace, { ...variables, input: { ...unlinked, title: 'Concurrent edit' } })]);
  assert.equal(raced.filter(result => !result.errors).length, 1);
  assert.equal(raced.find(result => result.errors).errors[0].extensions.code, 'CONFLICT');
  const stored = await Item.findById(item._id);
  assert.equal(stored.__v, 1);
  assert.deepEqual(stored.category_ids.map(String), [child._id]);
  assert.equal(stored.stock_entries[0].quantity.toString(), '0.1');
  assert.equal((await request(replace, variables)).errors[0].extensions.code, 'CONFLICT');
  const emptied = (await success(replace, { id: item._id, version: 1, input: { title: 'Unassigned', category_ids: [], stock_entries: [] } })).replaceInventoryItem;
  assert.equal(emptied.version, 2);
  assert.deepEqual(emptied.category_ids, []);
  assert.deepEqual(emptied.stock_entries, []);
  assert.ok(await Item.exists({ _id: item._id }));

  for (const [operation, id] of [['deleteLegacyCategory', root._id], ['deleteLegacyItem', item._id]]) {
    assert.ok((await request(`mutation($id: ID!) { ${operation}(id: $id) }`, { id })).errors);
  }
  const legacyCreate = 'mutation($title: String!, $quantity: Int!, $category: ID!) { createLegacyItem(title: $title, quantity: $quantity, category_id: $category) { _id quantity } }';
  const legacyInput = { title: 'Compatibility item', quantity: 0, category: legacyCategory.id };
  assert.equal((await request(legacyCreate, legacyInput, '')).errors[0].extensions.code, 'UNAUTHENTICATED');
  assert.ok((await request(legacyCreate, legacyInput, `Bearer ${signToken(otherUser)}`)).errors);
  for (const invalid of [{ category: root._id }, { quantity: -1 }, { quantity: 1.5 }, { title: '  ' }]) {
    assert.ok((await request(legacyCreate, { ...legacyInput, ...invalid })).errors);
  }
  assert.ok((await request('mutation { createLegacyCategory(title: "Forged", user_id: "other") { _id } }')).errors);
  assert.ok((await request('mutation { createRecord(table: "Item", data: {}) }')).errors);
  const compat = (await success(legacyCreate, legacyInput)).createLegacyItem;
  assert.equal(compat.quantity, 0);
  assert.ok((await User.findById(user.id)).items.some(id => String(id) === compat._id));
  assert.ok((await Category.findById(legacyCategory.id)).items.some(id => String(id) === compat._id));
  const deleteList = 'mutation($id: ID!) { deleteLegacyCategory(id: $id) }';
  const deleteItem = 'mutation($id: ID!) { deleteLegacyItem(id: $id) }';
  assert.ok((await request(deleteList, { id: legacyCategory.id })).errors);
  assert.ok((await request(deleteItem, { id: compat._id }, `Bearer ${signToken(otherUser)}`)).errors);
  await success(deleteItem, { id: compat._id });
  assert.ok(!(await User.findById(user.id)).items.some(id => String(id) === compat._id));
  assert.ok(!(await Category.findById(legacyCategory.id)).items.some(id => String(id) === compat._id));
  const disposable = (await success('mutation { createLegacyCategory(title: "Disposable") { _id } }')).createLegacyCategory;
  await success(deleteList, { id: disposable._id });
  assert.ok(!(await User.findById(user.id)).categories.some(id => String(id) === disposable._id));
  console.log('PASS: typed legacy operations, ownership, canonical guards, nonempty deletion rejection, and backlink cleanup');
  const snapshotQuery = '{ myInventory { categories { _id title } items { _id title stock_totals { quantity unit } } locations { _id title } totals { quantity unit } legacy_item_count legacy_category_count } }';
  assert.equal((await request(snapshotQuery, {}, '')).errors[0].extensions.code, 'UNAUTHENTICATED');
  const own = (await success(snapshotQuery)).myInventory;
  assert.ok(own.items.some(value => value._id === item._id));
  assert.ok(own.legacy_item_count > 0);
  assert.ok(own.legacy_category_count > 0);
  assert.ok(!own.categories.some(value => value._id === legacyCategory.id));
  const other = await request(snapshotQuery, {}, `Bearer ${signToken(otherUser)}`);
  assert.equal(other.errors, undefined);
  assert.deepEqual(other.data.myInventory, { categories: [], items: [], locations: [], totals: [], legacy_item_count: 0, legacy_category_count: 0 });
  console.log('PASS: owner-scoped inventory snapshot, anonymous rejection, other-account isolation, and legacy exclusion');
};
