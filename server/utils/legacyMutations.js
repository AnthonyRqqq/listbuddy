const { Category, Item, User } = require('../models');
const { requireOwner } = require('./inventory');

function title(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Name is required.');
  return value.trim();
}

async function ownedLegacy(Model, id, owner) {
  const record = await Model.findOne({ _id: id, primary_user: owner });
  if (!record) throw new Error('Record not found or unavailable.');
  if (record.parent_category !== undefined || record.category_ids !== undefined || record.stock_entries !== undefined) {
    throw new Error('Use the inventory operations for this record.');
  }
  return record;
}

// The schema wraps these operations in the same owner transaction as canonical writes.
const mutations = {
  createLegacyCategory: async (_, args, context) => {
    const owner = await requireOwner(context);
    const category = await Category.create({ title: title(args.title), primary_user: owner });
    await User.updateOne({ _id: owner }, { $addToSet: { categories: category._id } });
    return category;
  },
  createLegacyItem: async (_, { title: name, quantity, category_id }, context) => {
    const owner = await requireOwner(context);
    const category = await ownedLegacy(Category, category_id, owner);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 2147483647) {
      throw new Error('Quantity must be a nonnegative whole number up to 2147483647.');
    }
    const item = await Item.create({ title: title(name), quantity, primary_user: owner });
    await Category.updateOne({ _id: category._id }, { $addToSet: { items: item._id }, $inc: { __v: 1 } });
    await User.updateOne({ _id: owner }, { $addToSet: { items: item._id } });
    return item;
  },
  deleteLegacyCategory: async (_, { id }, context) => {
    const owner = await requireOwner(context);
    const category = await ownedLegacy(Category, id, owner);
    if (category.items.length || category.subcategory.length ||
        await Category.exists({ parent_category: id }) || await Item.exists({ category_ids: id })) {
      throw new Error('Remove all items and children before deleting this list.');
    }
    if (await Category.exists({ subcategory: id, primary_user: { $ne: owner } }) ||
        await User.exists({ categories: id, _id: { $ne: owner } })) {
      throw new Error('Invalid cross-owner references require migration review before deletion.');
    }
    await Category.updateMany({ subcategory: id, primary_user: owner }, { $pull: { subcategory: category._id }, $inc: { __v: 1 } });
    await User.updateOne({ _id: owner }, { $pull: { categories: category._id } });
    await Category.deleteOne({ _id: category._id });
    return id;
  },
  deleteLegacyItem: async (_, { id }, context) => {
    const owner = await requireOwner(context);
    const item = await ownedLegacy(Item, id, owner);
    if (await Category.exists({ items: id, primary_user: { $ne: owner } }) ||
        await Item.exists({ related_items: id, primary_user: { $ne: owner } }) ||
        await User.exists({ items: id, _id: { $ne: owner } })) {
      throw new Error('Invalid cross-owner references require migration review before deletion.');
    }
    await Category.updateMany({ items: id, primary_user: owner }, { $pull: { items: item._id }, $inc: { __v: 1 } });
    await Item.updateMany({ related_items: id, primary_user: owner }, { $pull: { related_items: item._id }, $inc: { __v: 1 } });
    await User.updateOne({ _id: owner }, { $pull: { items: item._id } });
    await Item.deleteOne({ _id: item._id });
    return id;
  },
};

module.exports = { mutations };
