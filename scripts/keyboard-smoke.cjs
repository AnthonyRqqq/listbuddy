const assert = require('node:assert/strict');
const { expect } = require('@playwright/test');

module.exports = async function keyboardSmoke(page) {
  const trigger = page.getByRole('button', { name: 'Create category', exact: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Create category', exact: true });
    await dialog.waitFor();
    await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    for (let index = 0; index < 12; index++) {
      await page.keyboard.press(index < 6 ? 'Tab' : 'Shift+Tab');
      assert.equal(await dialog.evaluate(element => element.contains(document.activeElement)), true, 'Dialog must contain keyboard focus');
    }
    assert.equal(await dialog.evaluate(element => element.getBoundingClientRect().width <= innerWidth), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await expect(trigger).toBeFocused();
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Create category', exact: true });
  await dialog.getByLabel('Name', { exact: true }).focus();
  await page.keyboard.type('Keyboard category');
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Delete category Keyboard category', exact: true }).focus();
  await page.keyboard.press('Enter');
  const confirmation = page.getByRole('dialog', { name: 'Delete Keyboard category', exact: true });
  await confirmation.getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await expect(confirmation.getByRole('button', { name: 'Delete permanently' })).toBeFocused();
  await page.keyboard.press('Enter');
  await confirmation.waitFor({ state: 'hidden' });
  console.log('PASS: desktop/mobile dialog focus containment, Escape focus restoration, keyboard creation and confirmed deletion');
};
