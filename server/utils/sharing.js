const { GraphQLError } = require('graphql');
const { Category, Item, Location, User } = require('../models');
const { requireOwner } = require('./inventory');
const { stockTotals } = require('./quantities');
const rank = { viewer: 1, editor: 2, owner: 3 };
const key = value => String(value?._id || value);
const unavailable = () => new GraphQLError('Record not found or unavailable.', { extensions: { code: 'FORBIDDEN' } });
const conflict = () => new GraphQLError('This record changed. Reload before saving again.', { extensions: { code: 'CONFLICT' } });

// Walk the whole ancestor chain even after finding a grant: malformed chains fail closed.
function categoryRole(category, userId, byId) {
  if (!category) return null;
  if (key(category.primary_user) === key(userId)) return 'owner';
  let role = null;
  const seen = new Set();
  let current = category;
  while (current) {
    if (seen.has(key(current)) || current.parent_category === undefined ||
        key(current.primary_user) !== key(category.primary_user)) return null;
    seen.add(key(current));
    for (const grant of current.grants || []) {
      if (key(grant.user_id) === key(userId) && (rank[grant.role] || 0) > (rank[role] || 0)) role = grant.role;
    }
    if (!current.parent_category) return role;
    current = byId.get(key(current.parent_category));
    if (!current) return null;
  }
  return role;
}

function itemRole(item, userId, state) {
  if (key(item.primary_user) === key(userId)) return 'owner';
  if (!Array.isArray(item.category_ids) || !Array.isArray(item.stock_entries)) return null;
  let role = null;
  for (const id of item.category_ids) {
    const category = state.byId.get(key(id));
    if (!category || key(category.primary_user) !== key(item.primary_user)) continue;
    const candidate = state.roles.get(key(id));
    if ((rank[candidate] || 0) > (rank[role] || 0)) role = candidate;
  }
  return role;
}

async function accessState(userId) {
  const direct = await Category.find({ parent_category: { $exists: true }, $or: [
    { primary_user: userId }, { 'grants.user_id': userId },
  ] });
  const owners = [...new Set(direct.map(category => key(category.primary_user)))];
  const categories = await Category.find({ primary_user: { $in: owners }, parent_category: { $exists: true } });
  const byId = new Map(categories.map(category => [key(category), category]));
  const roles = new Map(categories.map(category => [key(category), categoryRole(category, userId, byId)]));
  return { categories, byId, roles };
}

function itemView(item, role, state) {
  return {
    _id: item._id, title: item.title, version: item.__v ?? 0, effective_role: role,
    category_ids: item.category_ids.filter(id => state.roles.get(key(id)) &&
      key(state.byId.get(key(id))?.primary_user) === key(item.primary_user)),
    stock_entries: item.stock_entries, stock_totals: stockTotals([item]),
  };
}

async function sharedInventory(_, args, context) {
  const userId = await requireOwner(context);
  const state = await accessState(userId);
  const categories = state.categories.filter(category => state.roles.get(key(category)) && key(category.primary_user) !== key(userId));
  const candidates = await Item.find({ category_ids: { $in: categories.map(category => category._id) },
    stock_entries: { $exists: true }, primary_user: { $ne: userId } });
  const items = candidates.filter(item => itemRole(item, userId, state));
  const references = items.flatMap(item => item.stock_entries.filter(entry => entry.location).map(entry => ({
    _id: entry.location, primary_user: item.primary_user,
  })));
  const locations = references.length ? await Location.find({ $or: references }) : [];
  const allowedLocations = new Set(locations.map(key));
  return {
    categories: categories.map(category => ({ _id: category._id, title: category.title,
      parent_category_id: state.roles.get(key(category.parent_category)) ? category.parent_category : null,
      effective_role: state.roles.get(key(category)),
    })),
    items: items.map(item => ({ ...itemView(item, itemRole(item, userId, state), state),
      stock_entries: item.stock_entries.map(entry => ({ _id: entry._id, quantity: entry.quantity, unit: entry.unit,
        location: allowedLocations.has(key(entry.location)) ? entry.location : null })),
    })),
    locations: locations.map(location => ({ _id: location._id, title: location.title })),
    totals: stockTotals(items), legacy_item_count: 0, legacy_category_count: 0,
  };
}

async function ownedCategory(id, context) {
  const owner = await requireOwner(context);
  const category = await Category.findOne({ _id: id, primary_user: owner, parent_category: { $exists: true } });
  if (!category) throw unavailable();
  return category;
}

async function categoryShares(_, { categoryId }, context) {
  const category = await ownedCategory(categoryId, context);
  const users = await User.find({ _id: { $in: category.grants.map(grant => grant.user_id) } });
  return category.grants.map(grant => ({ user_id: grant.user_id,
    email: users.find(user => key(user) === key(grant.user_id))?.email || '(deleted account)', role: grant.role,
  }));
}

async function changeShare(categoryId, userId, role, context) {
  // Compare-and-set prevents two different grant edits from losing each other.
  for (let attempt = 0; attempt < 3; attempt++) {
    const category = await ownedCategory(categoryId, context);
    if (key(category.primary_user) === key(userId)) throw new Error('The owner already has full access.');
    const grants = category.grants.filter(grant => key(grant.user_id) !== key(userId)).map(grant => grant.toObject());
    if (role) grants.push({ user_id: userId, role });
    const result = await Category.updateOne({ _id: category._id, primary_user: category.primary_user, __v: category.__v }, {
      $set: { grants }, $inc: { __v: 1 },
    });
    if (result.modifiedCount === 1) return true;
  }
  throw conflict();
}

async function editableItem(id, context) {
  const userId = await requireOwner(context);
  const state = await accessState(userId);
  const item = await Item.findById(id);
  if (!item || (rank[itemRole(item, userId, state)] || 0) < rank.editor) throw unavailable();
  if (!Array.isArray(item.category_ids) || !Array.isArray(item.stock_entries)) throw new Error('Item requires migration before editing.');
  return { userId, state, item };
}

async function saveItem(item, expectedVersion, fields) {
  if (expectedVersion < 0 || item.__v !== expectedVersion) throw conflict();
  await item.validate();
  const data = item.toObject();
  const updated = await Item.findOneAndUpdate({ _id: item._id, primary_user: item.primary_user, __v: expectedVersion }, {
    $set: Object.fromEntries(fields.map(field => [field, data[field]])), $inc: { __v: 1 },
  }, { new: true });
  if (!updated) throw conflict();
  return { _id: updated._id, version: updated.__v };
}

const mutations = {
  setCategoryShare: async (_, { categoryId, email, role }, context) => {
    await ownedCategory(categoryId, context);
    const user = await User.findOne({ email: email.trim() });
    if (!user) throw new Error('No registered account matches that email.');
    if (!['viewer', 'editor'].includes(role)) throw new Error('Invalid sharing role.');
    return changeShare(categoryId, user._id, role, context);
  },
  removeCategoryShare: (_, { categoryId, userId }, context) => changeShare(categoryId, userId, null, context),
  updateItemContents: async (_, { id, expected_version, input }, context) => {
    const { item, userId } = await editableItem(id, context);
    if (!input.title.trim()) throw new Error('Title must not be blank.');
    if (key(item.primary_user) !== key(userId)) {
      const snapshot = await sharedInventory(null, {}, context);
      const allowed = new Set(snapshot.locations.map(key));
      if (input.stock_entries.some(entry => entry.location_id && !allowed.has(key(entry.location_id)))) throw unavailable();
    }
    item.title = input.title.trim();
    item.stock_entries = input.stock_entries.map(entry => ({ quantity: entry.quantity, unit: entry.unit, location: entry.location_id }));
    return saveItem(item, expected_version, ['title', 'stock_entries']);
  },
  setItemCategoryMembership: async (_, { id, categoryId, linked, expected_version }, context) => {
    const { item, state } = await editableItem(id, context);
    const category = state.byId.get(key(categoryId));
    if (!category || key(category.primary_user) !== key(item.primary_user) ||
        (rank[state.roles.get(key(categoryId))] || 0) < rank.editor) throw unavailable();
    const ids = item.category_ids.filter(value => key(value) !== key(categoryId));
    if (linked) ids.push(category._id);
    item.category_ids = ids;
    return saveItem(item, expected_version, ['category_ids']);
  },
};

module.exports = { categoryRole, itemRole, accessState, sharedInventory, categoryShares, mutations };
