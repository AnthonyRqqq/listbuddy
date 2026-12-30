const assert = require('node:assert/strict');
const { Item } = require('../server/models');
const { signToken } = require('../server/utils/auth');

module.exports = async function sharingUiSmoke(browser, baseURL, fixtures) {
  const { owner, editor, viewer, root, child, hidden, location } = fixtures;
  const item = await Item.create({ title: 'Browser shared stock', primary_user: owner._id,
    category_ids: [child._id, hidden._id], stock_entries: [{ quantity: '1.25', unit: 'kg', location: location._id }] });
  const contexts = [];
  const errors = [];
  async function accountPage(user, route) {
    const context = await browser.newContext(); contexts.push(context);
    await context.addInitScript(token => localStorage.setItem('id_token', token), signToken(user));
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(baseURL + route);
    return page;
  }
  try {
    const ownerPage = await accountPage(owner, '/lists');
    await ownerPage.getByRole('button', { name: `Share ${root.title}`, exact: true }).click();
    const shareDialog = ownerPage.getByRole('dialog', { name: `Share ${root.title}`, exact: true });
    await shareDialog.getByRole('button', { name: `Remove access for ${viewer.email}` }).click();
    await shareDialog.getByText('No direct shares.', { exact: true }).waitFor();
    await shareDialog.getByLabel('Registered email').fill(viewer.email);
    await shareDialog.getByLabel('Role', { exact: true }).selectOption('viewer');
    await shareDialog.getByRole('button', { name: 'Save access' }).click();
    await shareDialog.getByRole('button', { name: `Remove access for ${viewer.email}` }).waitFor();
    const viewerPage = await accountPage(viewer, '/lists?shared');
    const viewerCard = viewerPage.getByRole('article', { name: item.title, exact: true });
    await viewerCard.getByRole('button', { name: item.title, exact: false }).first().click();
    await viewerCard.getByText('Viewer — read only', { exact: true }).waitFor();
    assert.equal(await viewerCard.getByRole('button', { name: `Edit ${item.title}` }).count(), 0);
    assert.equal(await viewerPage.getByText(hidden.title, { exact: true }).count(), 0);
    await viewerPage.setViewportSize({ width: 390, height: 844 });
    assert.equal(await viewerPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const editorPage = await accountPage(editor, '/lists?shared');
    const editorCard = editorPage.getByRole('article', { name: item.title, exact: true });
    await editorCard.getByRole('button', { name: item.title, exact: false }).first().click();
    await editorCard.getByRole('button', { name: `Edit ${item.title}` }).click();
    const editDialog = editorPage.getByRole('dialog', { name: 'Edit item', exact: true });
    assert.equal(await editDialog.getByRole('group', { name: 'Category memberships' }).count(), 0);
    await editDialog.getByLabel('Quantity').fill('2.5');
    await editDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await editDialog.waitFor({ state: 'hidden' });
    await editorCard.getByText('2.5 kg', { exact: true }).waitFor();
    assert.deepEqual((await Item.findById(item._id)).category_ids.map(String), [child.id, hidden.id]);
    await editorPage.setViewportSize({ width: 390, height: 844 });
    assert.equal(await editorPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await editorCard.getByRole('button', { name: `Edit ${item.title}` }).click();
    await editDialog.getByLabel('Quantity').fill('9.5');
    await ownerPage.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await ownerPage.getByRole('button', { name: `Share ${child.title}`, exact: true }).click();
    await ownerPage.getByRole('button', { name: `Remove access for ${editor.email}` }).click();
    await ownerPage.getByText('No direct shares.', { exact: true }).waitFor();
    await editDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await editDialog.getByRole('alert').filter({ hasText: 'unavailable' }).waitFor();
    assert.equal(await editDialog.getByLabel('Quantity').inputValue(), '9.5');
    await editDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await editorPage.getByRole('button', { name: 'Refresh inventory', exact: true }).click();
    await editorCard.waitFor({ state: 'hidden' });
    await viewerPage.getByRole('button', { name: 'Refresh inventory', exact: true }).click();
    await viewerCard.getByText('2.5 kg', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: owner sharing controls, viewer read-only UI, editor stock writes, hidden membership preservation, mobile width and revocation with draft retention');
  } finally { await Promise.all(contexts.map(context => context.close())); }
};
