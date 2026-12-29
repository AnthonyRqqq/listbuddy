const id = number => number.toString(16).padStart(24, '0');

module.exports = function migrationFixture() {
  const owner = id(1);
  const base = { primary_user: owner, date_created: '2026-01-01T00:00:00.000Z', __v: 0, notes: [], shared_users: [] };
  return {
    formatVersion: 1,
    users: [{ _id: owner, items: [id(20), id(21)], categories: [id(10)] }, { _id: id(2), items: [id(22)], categories: [id(12)] }],
    categories: [
      { ...base, _id: id(10), title: 'Workshop', subcategory: [id(11)], items: [id(20)], grants: [] },
      { ...base, _id: id(11), title: 'Fasteners', subcategory: [], items: [id(20), id(20)], grants: [] },
      { ...base, _id: id(12), primary_user: id(2), title: 'Already canonical', parent_category: null, subcategory: [], items: [], grants: [{ user_id: owner, role: 'viewer' }] },
    ],
    items: [
      { ...base, _id: id(20), title: 'Washers', quantity: 24, location: id(30), related_items: [], notes: [id(40)] },
      { ...base, _id: id(21), title: 'Unassigned zero stock', quantity: 0, related_items: [] },
      { ...base, _id: id(22), primary_user: id(2), title: 'Exact canonical stock', quantity: 0, category_ids: [id(12)], stock_entries: [
        { _id: id(50), quantity: '0.1', unit: 'kg', location: null },
        { _id: id(51), quantity: '0.2', unit: 'kg', location: null },
        { _id: id(52), quantity: '9007199254740993.125', unit: 'boxes', location: null },
      ], related_items: [] },
    ],
    locations: [{ ...base, _id: id(30), title: 'Shelf A', related_locations: [] }],
    notes: [{ ...base, _id: id(40), title: 'Packaging', text: 'Synthetic fixture only.' }],
  };
};
module.exports.id = id;
