// All arithmetic uses integer coefficients; quantities never pass through Number.
export function filteredInventory(items, categories, { search = '', category = 'all', location = 'all' } = {}) {
  const included = new Set([category]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of categories) {
      if (included.has(entry.parent_category_id) && !included.has(entry._id)) { included.add(entry._id); changed = true; }
    }
  }
  const seen = new Set();
  const matches = [];
  const totals = new Map();
  for (const item of items) {
    if (seen.has(item._id)) continue;
    seen.add(item._id);
    if (!item.title.toLowerCase().includes(search.trim().toLowerCase())) continue;
    if (category === 'unassigned' ? item.category_ids.length > 0 : category !== 'all' && !item.category_ids.some(id => included.has(id))) continue;
    const entries = item.stock_entries.filter(entry => location === 'all' || (location === 'unspecified' ? !entry.location_id : entry.location_id === location));
    if (location !== 'all' && !entries.length) continue;
    matches.push(item);
    for (const entry of entries) {
      const [whole, fraction = ''] = entry.quantity.split('.');
      const previous = totals.get(entry.unit || null) || { coefficient: 0n, scale: 0 };
      const scale = Math.max(previous.scale, fraction.length);
      totals.set(entry.unit || null, { scale, coefficient: previous.coefficient * 10n ** BigInt(scale - previous.scale)
        + BigInt(whole + fraction) * 10n ** BigInt(scale - fraction.length) });
    }
  }
  return { items: matches, totals: [...totals].map(([unit, { coefficient, scale }]) => {
    const digits = coefficient.toString().padStart(scale + 1, '0');
    const fraction = scale ? digits.slice(-scale).replace(/0+$/, '') : '';
    return { unit, quantity: (scale ? digits.slice(0, -scale) : digits) + (fraction ? `.${fraction}` : '') };
  }) };
}
