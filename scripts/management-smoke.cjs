const assert = require('node:assert/strict');
const { User, Category, Item, Location } = require('../server/models');
const { signToken } = require('../server/utils/auth');
const { transactional } = require('../server/utils/inventoryTransaction');

module.exports = async function managementSmoke(url) {
  const owner = await User.create({ email: 'management@example.com', password: 'test-password' });
  const other = await User.create({ email: 'management-other@example.com', password: 'test-password' });
  async function request(query, variables, user = owner) {
    return (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${signToken(user)}` }, body: JSON.stringify({ query, variables }) })).json();
  }
  const createCategory = title => Category.create({ title, primary_user: owner._id, parent_category: null });
  const a = await createCategory('Move A'); const b = await createCategory('Move B');
  const move = 'mutation($id: ID!, $parent: ID, $v: Int!) { moveInventoryCategory(id: $id, parent_category_id: $parent, expected_version: $v) }';
  assert.ok((await request(move, { id: a.id, parent: b.id, v: 0 }, other)).errors);
  const moved = await Promise.all([request(move, { id: a.id, parent: b.id, v: 0 }), request(move, { id: b.id, parent: a.id, v: 0 })]);
  assert.equal(moved.filter(result => !result.errors).length, 1, JSON.stringify(moved));
  const storedA = await Category.findById(a._id); const storedB = await Category.findById(b._id);
  assert.ok(!(storedA.parent_category?.equals(b._id) && storedB.parent_category?.equals(a._id)));
  const deletion = kind => `mutation($id: ID!, $v: Int!) { deleteInventory${kind}(id: $id, expected_version: $v) }`;
  const parent = storedA.parent_category ? storedB : storedA;
  assert.ok((await request(deletion('Category'), { id: parent.id, v: parent.__v })).errors);

  const category = await createCategory('Link race');
  const item = await Item.create({ title: 'Race item', primary_user: owner._id, category_ids: [], stock_entries: [] });
  const link = 'mutation($id: ID!, $category: ID!) { setItemCategoryMembership(id: $id, categoryId: $category, linked: true, expected_version: 0) { version } }';
  const linked = await Promise.all([request(link, { id: item.id, category: category.id }), request(deletion('Category'), { id: category.id, v: 0 })]);
  assert.equal(linked.filter(result => !result.errors).length, 1, JSON.stringify(linked));
  const currentItem = await Item.findById(item._id);
  if (currentItem.category_ids.length) assert.ok(await Category.exists({ _id: category._id }));

  const location = await Location.create({ title: 'Location race', primary_user: owner._id });
  const stockItem = await Item.create({ title: 'Stock race', primary_user: owner._id, category_ids: [], stock_entries: [] });
  const stock = 'mutation($id: ID!, $location: ID!) { updateItemContents(id: $id, expected_version: 0, input: { title: "Stock race", stock_entries: [{ quantity: "1.25", location_id: $location }] }) { version } }';
  const stocked = await Promise.all([request(stock, { id: stockItem.id, location: location.id }), request(deletion('Location'), { id: location.id, v: 0 })]);
  assert.equal(stocked.filter(result => !result.errors).length, 1, JSON.stringify(stocked));
  const currentStock = await Item.findById(stockItem._id);
  if (currentStock.stock_entries.length) assert.ok(await Location.exists({ _id: location._id }));

  // Prove creates, follow-up writes, and the owner's revision roll back together.
  const before = (await User.findById(owner._id)).inventory_revision;
  await assert.rejects(transactional('createInventoryItem', async () => {
    const newCategory = await Category.create({ title: 'Rollback category', primary_user: owner._id, parent_category: null });
    const newLocation = await Location.create({ title: 'Rollback location', primary_user: owner._id });
    // Validation must see these uncommitted references in the same session.
    await Item.create({ title: 'Must roll back', primary_user: owner._id, category_ids: [newCategory._id], stock_entries: [{ location: newLocation._id, quantity: '1' }] });
    await Category.updateOne({ _id: a._id }, { $set: { title: 'Must also roll back' } });
    throw new Error('Deliberate rollback');
  })(null, {}, { userId: owner.id }), /Deliberate rollback/);
  assert.equal(await Item.exists({ title: 'Must roll back' }), null);
  assert.equal(await Category.exists({ title: 'Rollback category' }), null);
  assert.equal(await Location.exists({ title: 'Rollback location' }), null);
  assert.equal((await Category.findById(a._id)).title, 'Move A');
  assert.equal((await User.findById(owner._id)).inventory_revision, before);
  assert.ok((await request(deletion('Item'), { id: item.id, v: currentItem.__v }, other)).errors);
  assert.equal((await request(deletion('Item'), { id: item.id, v: currentItem.__v })).errors, undefined);
  assert.equal(await Item.findById(item._id), null);
  const shared = await createCategory('Revocation race');
  const sharedItem = await Item.create({ title: 'Revocation item', primary_user: owner._id, category_ids: [shared._id], stock_entries: [] });
  const granted = await request('mutation($id: ID!, $email: String!) { setCategoryShare(categoryId: $id, email: $email, role: editor) }', { id: shared.id, email: other.email });
  assert.equal(granted.errors, undefined);
  const edit = 'mutation($id: ID!, $v: Int!) { updateItemContents(id: $id, expected_version: $v, input: { title: "Race edited", stock_entries: [] }) { version } }';
  const revoked = await Promise.all([
    request('mutation($id: ID!, $user: ID!) { removeCategoryShare(categoryId: $id, userId: $user) }', { id: shared.id, user: other.id }),
    request(edit, { id: sharedItem.id, v: 0 }, other),
  ]);
  assert.equal(revoked[0].errors, undefined);
  if (revoked[1].errors) assert.equal(revoked[1].errors[0].extensions.code, 'FORBIDDEN');
  const afterRevocation = await Item.findById(sharedItem._id);
  assert.ok((await request(edit, { id: sharedItem.id, v: afterRevocation.__v }, other)).errors);
  assert.equal(afterRevocation.title, revoked[1].errors ? 'Revocation item' : 'Race edited');
  console.log('PASS: real transaction rollback, opposing moves, link/delete and stock/location-delete races, ownership and permanent deletion');
};
