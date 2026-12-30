const assert = require('node:assert/strict');
const { Item } = require('../server/models');
const { signToken } = require('../server/utils/auth');

module.exports = async function inventoryUiSmoke(page, baseURL, user) {
  const failInventory = route => route.abort('failed');
  await page.route('**/graphql', failInventory);
  await page.goto(`${baseURL}/lists`);
  await page.getByRole('alert').filter({ hasText: 'Could not load inventory' }).waitFor();
  await page.unroute('**/graphql', failInventory);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.getByText('No items in this view.', { exact: true }).waitFor();
  await require('./keyboard-smoke.cjs')(page);
  async function create(kind, name, parent) {
    await page.getByRole('button', { name: `Create ${kind}`, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: `Create ${kind}`, exact: true });
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    if (parent) await dialog.getByLabel('Parent category').selectOption({ label: parent });
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  }
  await create('category', 'Supplies');
  await create('category', 'Workshop', 'Supplies');
  await create('location', 'Shelf A');
  await create('location', 'Shelf B');
  await page.getByRole('button', { name: 'Create item', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Create item', exact: true });
  await dialog.getByLabel('Name', { exact: true }).fill('Decimal supplies');
  await dialog.getByRole('checkbox', { name: 'Supplies', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Supplies / Workshop', exact: true }).check();
  for (const [index, quantity, unit, location] of [[1, '0.1', 'kg', 'Shelf A'], [2, '0.2', 'kg', 'Shelf B'], [3, '2.25', '', 'Unspecified location']]) {
    await dialog.getByRole('button', { name: 'Add stock entry' }).click();
    const entry = dialog.getByRole('group', { name: `Stock entry ${index}`, exact: true });
    await entry.getByLabel('Quantity').fill(quantity);
    await entry.getByLabel('Unit', { exact: true }).fill(unit);
    await entry.getByLabel('Location', { exact: true }).selectOption({ label: location });
  }
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  const card = page.getByRole('article', { name: 'Decimal supplies', exact: true });
  await card.getByText('0.3 kg', { exact: true }).waitFor();
  await card.getByRole('button', { name: 'Decimal supplies', exact: false }).first().click();
  await page.getByRole('region', { name: 'Inventory totals' }).getByText('0.3 kg', { exact: true }).waitFor();
  assert.equal(await card.count(), 1);
  await page.getByRole('button', { name: 'Rename Shelf A', exact: true }).click();
  const rename = page.getByRole('dialog', { name: 'Edit location', exact: true });
  await rename.getByLabel('Name', { exact: true }).fill('Shelf A renamed');
  await rename.getByRole('button', { name: 'Save', exact: true }).click();
  await rename.waitFor({ state: 'hidden' });
  await card.getByText('Shelf A renamed: 0.1 kg', { exact: true }).waitFor();
  await page.reload();
  await card.getByText('0.3 kg', { exact: true }).waitFor();
  await page.getByLabel('Show items').selectOption({ label: 'Supplies / Workshop' });
  await card.waitFor();
  await page.getByLabel('Show items').selectOption({ label: 'Supplies' });
  await page.getByLabel('Search item names').fill('decimal');
  await page.getByLabel('Filter by location', { exact: true }).selectOption({ label: 'Shelf A renamed' });
  await page.getByRole('region', { name: 'Filtered totals', exact: true }).getByText('0.1 kg', { exact: true }).waitFor();
  await page.getByRole('region', { name: 'Inventory totals', exact: true }).getByText('0.3 kg', { exact: true }).waitFor();
  await page.getByLabel('Search item names').fill('no-match');
  await page.getByText('No items in this view.', { exact: true }).waitFor();
  await page.getByLabel('Search item names').fill('');
  await page.getByLabel('Filter by location', { exact: true }).selectOption('all');

  await card.getByRole('button', { name: 'Edit Decimal supplies' }).click();
  dialog = page.getByRole('dialog', { name: 'Edit item', exact: true });
  const current = await Item.findOne({ primary_user: user._id, title: 'Decimal supplies' });
  const input = {
    title: current.title, category_ids: current.category_ids.map(String),
    stock_entries: [{ quantity: '4.5', unit: 'kg' }],
  };
  const response = await fetch(`${baseURL}/graphql`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${signToken(user)}` },
    body: JSON.stringify({ query: 'mutation($id: ID!, $version: Int!, $input: InventoryItemInput!) { replaceInventoryItem(id: $id, expected_version: $version, input: $input) { version } }', variables: { id: current.id, version: current.__v, input } }),
  });
  assert.equal((await response.json()).errors, undefined);
  await dialog.getByLabel('Name', { exact: true }).fill('Stale draft');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'changed elsewhere' }).waitFor();
  assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Stale draft');
  await page.route('**/graphql', failInventory);
  await dialog.getByRole('button', { name: 'Discard draft and reload latest item' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Could not reload' }).waitFor();
  assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Stale draft');
  assert.equal(await dialog.getByRole('button', { name: 'Discard draft and reload latest item' }).isEnabled(), true);
  await page.unroute('**/graphql', failInventory);
  await dialog.getByRole('button', { name: 'Discard draft and reload latest item' }).click();
  await dialog.getByRole('group', { name: 'Stock entry 1', exact: true }).getByLabel('Quantity').waitFor();
  await page.waitForFunction(() => document.querySelector('[role="dialog"] input[inputmode="decimal"]')?.value === '4.5');
  assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Decimal supplies');
  await dialog.getByRole('checkbox', { name: 'Supplies', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Supplies / Workshop', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByLabel('Show items').selectOption('unassigned');
  await card.getByText('Unassigned', { exact: true }).waitFor();
  const unlinked = await Item.findById(current._id);
  assert.deepEqual(unlinked.category_ids.map(String), []);
  assert.equal(unlinked.stock_entries[0].quantity.toString(), '4.5');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await card.getByRole('button', { name: 'Edit Decimal supplies' }).click();
  await dialog.getByRole('button', { name: 'Remove entry 1' }).click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await card.getByText('No stock entries.', { exact: true }).waitFor();
  assert.equal((await Item.findById(current._id)).stock_entries.length, 0);
  await page.setViewportSize({ width: 1280, height: 720 });
  // Move the child out of the root, then delete the now-empty categories.
  await page.getByRole('button', { name: 'Move Workshop', exact: true }).click();
  const moveDialog = page.getByRole('dialog', { name: 'Move Workshop', exact: true });
  await moveDialog.getByLabel('New parent category').selectOption('');
  await moveDialog.getByRole('button', { name: 'Move category', exact: true }).click();
  await moveDialog.waitFor({ state: 'hidden' });
  async function remove(buttonName, title) {
    await page.getByRole('button', { name: buttonName, exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: `Delete ${title}`, exact: true });
    assert.equal(await confirmation.getByRole('button', { name: 'Delete permanently' }).isEnabled(), false);
    await confirmation.getByRole('checkbox', { name: 'I understand this deletion is permanent.' }).check();
    await confirmation.getByRole('button', { name: 'Delete permanently' }).click();
    await confirmation.waitFor({ state: 'hidden' });
  }
  await remove('Delete category Supplies', 'Supplies');
  await remove('Delete category Workshop', 'Workshop');
  await remove('Delete location Shelf A renamed', 'Shelf A renamed');
  await remove('Delete item Decimal supplies', 'Decimal supplies');
  assert.equal(await Item.findById(current._id), null);
  await card.waitFor({ state: 'hidden' });
  console.log('PASS: owner category move, confirmed empty-category/location deletion, and permanent item deletion UI');
  console.log('PASS: inventory UI nesting, reusable locations, mixed decimals, deduplicated totals, persistence, conflict reload, unlinking, empty stock, and mobile width');
};
