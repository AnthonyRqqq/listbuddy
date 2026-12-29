const { GraphQLError } = require('graphql');
const { Category, Item, Location, User } = require('../models');
const { AuthenticationError } = require('./auth');
const { stockTotals } = require('./quantities');

async function myInventory(_, args, context) {
  const owner = await requireOwner(context);
  const [categories, items, locations] = await Promise.all([
    Category.find({ primary_user: owner }), Item.find({ primary_user: owner }), Location.find({ primary_user: owner }),
  ]);
  const canonicalCategories = categories.filter(category => category.parent_category !== undefined);
  const canonicalItems = items.filter(item => Array.isArray(item.category_ids) && Array.isArray(item.stock_entries));
  const categoryIds = new Set(canonicalCategories.map(category => String(category._id)));
  const locationIds = new Set(locations.map(location => String(location._id)));
  return {
    categories: canonicalCategories.map(category => ({ _id: category._id, title: category.title, version: category.__v ?? 0, parent_category_id: categoryIds.has(String(category.parent_category)) ? category.parent_category : null })),
    items: canonicalItems.map(item => ({
      _id: item._id, title: item.title, version: item.__v ?? 0,
      category_ids: item.category_ids.filter(id => categoryIds.has(String(id))),
      stock_entries: item.stock_entries.map(entry => ({ _id: entry._id, quantity: entry.quantity, unit: entry.unit,
        location: locationIds.has(String(entry.location)) ? entry.location : null })), stock_totals: stockTotals([item]),
    })),
    locations: locations.map(location => ({ _id: location._id, title: location.title, version: location.__v ?? 0 })),
    totals: stockTotals(canonicalItems),
    legacy_item_count: items.length - canonicalItems.length,
    legacy_category_count: categories.length - canonicalCategories.length,
  };
}

async function requireOwner(context) {
  if (!context?.userId || !await User.exists({ _id: context.userId })) throw AuthenticationError;
  return context.userId;
}

function title(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Title must not be blank.');
  return value.trim();
}

function itemData(input) {
  return {
    title: title(input.title),
    category_ids: input.category_ids,
    stock_entries: input.stock_entries.map(entry => ({
      quantity: entry.quantity, unit: entry.unit, location: entry.location_id,
    })),
  };
}

async function canonicalCategories(ids, owner) {
  const count = await Category.countDocuments({
    _id: { $in: ids }, primary_user: owner, parent_category: { $exists: true },
  });
  if (count !== ids.length) throw new Error('Categories must be unique, owned, and migrated before linking.');
}

const mutations = {
  renameInventoryLocation: async (_, { id, expected_version, title: value }, context) => {
    const owner = await requireOwner(context);
    const location = await Location.findOne({ _id: id, primary_user: owner });
    if (!location) throw new Error('Location not found or unavailable.');
    if (expected_version < 0 || location.__v !== expected_version) throw conflict();
    const updated = await Location.findOneAndUpdate({ _id: id, primary_user: owner, __v: expected_version }, {
      $set: { title: title(value) }, $inc: { __v: 1 },
    }, { new: true });
    if (!updated) throw conflict();
    return updated;
  },
  createInventoryCategory: async (_, { input }, context) => {
    const owner = await requireOwner(context);
    return Category.create({ title: title(input.title), primary_user: owner, parent_category: input.parent_category_id ?? null });
  },
  createInventoryLocation: async (_, { title: value }, context) => {
    const owner = await requireOwner(context);
    return Location.create({ title: title(value), primary_user: owner });
  },
  createInventoryItem: async (_, { input }, context) => {
    const owner = await requireOwner(context);
    await canonicalCategories(input.category_ids, owner);
    return Item.create({ ...itemData(input), primary_user: owner });
  },
  replaceInventoryItem: async (_, { id, expected_version, input }, context) => {
    const owner = await requireOwner(context);
    const item = await Item.findOne({ _id: id, primary_user: owner });
    if (!item) throw new Error('Item not found in your inventory.');
    if (item.stock_entries === undefined || item.category_ids === undefined) throw new Error('Item requires migration before editing.');
    if (expected_version < 0 || item.__v !== expected_version) throw conflict();
    await canonicalCategories(input.category_ids, owner);
    item.set(itemData(input));
    await item.validate();
    const data = item.toObject();
    // Validation precedes a single atomic compare-and-set. No stale write can win.
    const updated = await Item.findOneAndUpdate({ _id: id, primary_user: owner, __v: expected_version }, {
      $set: { title: data.title, category_ids: data.category_ids, stock_entries: data.stock_entries },
      $inc: { __v: 1 },
    }, { new: true });
    if (!updated) throw conflict();
    return updated;
  },
};

function conflict() {
  return new GraphQLError('This item changed. Reload it before saving again.', { extensions: { code: 'CONFLICT' } });
}

module.exports = { requireOwner, mutations, myInventory };
