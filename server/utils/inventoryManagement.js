const { GraphQLError } = require('graphql');
const { Category, Item, Location, Note, User } = require('../models');
const { requireOwner } = require('./inventory');

async function ownedVersion(Model, id, expectedVersion, context) {
  const owner = await requireOwner(context);
  const record = await Model.findOne({ _id: id, primary_user: owner });
  if (!record) throw new Error('Record not found or unavailable.');
  if (expectedVersion < 0 || (record.__v ?? 0) !== expectedVersion) {
    throw new GraphQLError('This record changed. Refresh inventory before trying again.', { extensions: { code: 'CONFLICT' } });
  }
  return record;
}

// Exported resolvers are always wrapped by inventoryTransaction at the schema boundary.
const mutations = {
  moveInventoryCategory: async (_, { id, parent_category_id, expected_version }, context) => {
    const category = await ownedVersion(Category, id, expected_version, context);
    if (category.parent_category === undefined) throw new Error('Category requires migration first.');
    category.parent_category = parent_category_id ?? null;
    await category.validate();
    await Category.updateOne({ _id: category._id }, { $set: { parent_category: category.parent_category }, $inc: { __v: 1 } });
    return true;
  },
  deleteInventoryCategory: async (_, { id, expected_version }, context) => {
    const category = await ownedVersion(Category, id, expected_version, context);
    if (category.parent_category === undefined) throw new Error('Category requires migration first.');
    if (category.items.length || category.subcategory.length ||
        await Category.exists({ $or: [{ parent_category: id }, { subcategory: id }] }) ||
        await Item.exists({ category_ids: id })) throw new Error('Move or unlink all children and items before deleting this category.');
    await User.updateMany({ _id: category.primary_user }, { $pull: { categories: category._id } });
    await Category.deleteOne({ _id: category._id });
    return id;
  },
  deleteInventoryLocation: async (_, { id, expected_version }, context) => {
    const location = await ownedVersion(Location, id, expected_version, context);
    for (const Model of [Item, Category, Note, Location]) {
      const filters = [{ location: id }];
      if (Model === Item) filters.push({ 'stock_entries.location': id });
      if (Model === Location) filters.push({ related_locations: id });
      if (await Model.exists({ $or: filters })) throw new Error('This location is still referenced. Remove its references before deleting it.');
    }
    await Location.deleteOne({ _id: location._id });
    return id;
  },
  deleteInventoryItem: async (_, { id, expected_version }, context) => {
    const item = await ownedVersion(Item, id, expected_version, context);
    if (!Array.isArray(item.category_ids) || !Array.isArray(item.stock_entries)) throw new Error('Item requires migration first.');
    if (await Category.exists({ items: id, primary_user: { $ne: item.primary_user } }) ||
        await Item.exists({ related_items: id, primary_user: { $ne: item.primary_user } })) {
      throw new Error('Invalid cross-owner references require migration review before deletion.');
    }
    await Category.updateMany({ primary_user: item.primary_user, items: id }, { $pull: { items: item._id } });
    await Item.updateMany({ primary_user: item.primary_user, related_items: id }, { $pull: { related_items: item._id }, $inc: { __v: 1 } });
    await User.updateOne({ _id: item.primary_user }, { $pull: { items: item._id } });
    await Item.deleteOne({ _id: item._id });
    return id;
  },
};
module.exports = { mutations };
