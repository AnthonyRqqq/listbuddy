const { Category, Item, Location, Note, User } = require('../models');
const { requireOwner } = require('./inventory');

const id = value => value?._id || value;
function ownedLinks(Model, field, multiple = true) {
  return async (record, _, context) => {
    if (!context?.userId) return multiple ? [] : null;
    const owner = await requireOwner(context);
    const values = multiple ? (record[field] || []) : [record[field]];
    const ids = values.filter(Boolean).map(id);
    if (!ids.length) return multiple ? [] : null;
    const found = await Model.find({ _id: { $in: ids }, primary_user: owner });
    return multiple ? found : found[0] || null;
  };
}

function installLegacyAccess(resolvers) {
  for (const name of ['Category', 'Item', 'Location', 'Note']) {
    resolvers[name] = { ...resolvers[name],
      notes: ownedLinks(Note, 'notes'),
      location: ownedLinks(Location, 'location', false),
      shared_users: () => [],
      primary_user: async (record, _, context) => {
        if (!context?.userId || String(id(record.primary_user)) !== String(context.userId)) return null;
        const owner = await requireOwner(context);
        return User.findById(owner);
      },
    };
  }
  Object.assign(resolvers.Category, { items: ownedLinks(Item, 'items'), subcategory: ownedLinks(Category, 'subcategory') });
  resolvers.Category.parent_category_id = async (record, args, context) => {
    const parent = await ownedLinks(Category, 'parent_category', false)(record, args, context);
    return parent?._id || null;
  };
  resolvers.Item.category_ids = async (record, args, context) => record.category_ids === undefined ? null
    : (await ownedLinks(Category, 'category_ids')(record, args, context)).map(category => category._id);
  resolvers.Item.stock_entries = async (record, _, context) => {
    if (record.stock_entries == null) return null;
    const owner = context?.userId ? await requireOwner(context) : null;
    const locations = owner ? await Location.find({ _id: { $in: record.stock_entries.map(entry => entry.location).filter(Boolean) }, primary_user: owner }) : [];
    const allowed = new Set(locations.map(location => String(location._id)));
    return record.stock_entries.map(entry => ({ _id: entry._id, quantity: entry.quantity, unit: entry.unit,
      location: allowed.has(String(id(entry.location))) ? entry.location : null }));
  };
  resolvers.Item.related_items = ownedLinks(Item, 'related_items');
  resolvers.Location.related_locations = ownedLinks(Location, 'related_locations');
  resolvers.User = {
    items: ownedLinks(Item, 'items'), categories: ownedLinks(Category, 'categories'),
  };
}
module.exports = { installLegacyAccess, ownedLinks };
