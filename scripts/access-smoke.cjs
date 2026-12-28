const assert = require('node:assert/strict');
const { Item, Category, Location, Note } = require('../server/models');
const { signToken } = require('../server/utils/auth');

module.exports = async function accessSmoke(url, owner, other) {
  const foreignCategory = await Category.create({ title: 'Private category', primary_user: other._id, parent_category: null });
  const foreignItem = await Item.create({ title: 'Private item', primary_user: other._id, stock_entries: [], category_ids: [] });
  const foreignLocation = await Location.create({ title: 'Private location', primary_user: other._id });
  const foreignNote = await Note.create({ title: 'Private note', text: 'Private text', primary_user: other._id });
  const ownedItem = await Item.create({ title: 'Corrupt references fixture', primary_user: owner._id });
  const ownedCategory = await Category.create({ title: 'Corrupt category fixture', primary_user: owner._id });
  // Deliberately simulate preexisting malformed references in this disposable database.
  await Item.collection.updateOne({ _id: ownedItem._id }, { $set: {
    category_ids: [foreignCategory._id], notes: [foreignNote._id], location: foreignLocation._id,
    related_items: [foreignItem._id], stock_entries: [], shared_users: [other._id],
  } });
  await Category.collection.updateOne({ _id: ownedCategory._id }, { $set: {
    parent_category: foreignCategory._id, items: [foreignItem._id], subcategory: [foreignCategory._id],
  } });
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${signToken(owner)}` },
    body: JSON.stringify({ query: `query($item: ID!, $category: ID!) {
      itemById(id: $item) { category_ids notes { text } location { title } related_items { title } shared_users { email } }
      categoryById(id: $category) { parent_category_id items { title } subcategory { title } }
    }`, variables: { item: ownedItem.id, category: ownedCategory.id } }),
  });
  const result = await response.json();
  assert.equal(result.errors, undefined);
  assert.deepEqual(result.data.itemById, { category_ids: [], notes: [], location: null, related_items: [], shared_users: [] });
  assert.deepEqual(result.data.categoryById, { parent_category_id: null, items: [], subcategory: [] });
  console.log('PASS: adversarial persisted legacy references cannot expose foreign records or relationship IDs');
};
