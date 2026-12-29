const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { User } = require('../models');
const { transactional, sessionPlugin } = require('../utils/inventoryTransaction');

test('transaction scope propagates to queries, validation and saves and is cleared afterwards', async t => {
  const hooks = [];
  sessionPlugin({ pre: (name, hook) => hooks.push({ name, hook }) });
  let ended = false;
  const session = { withTransaction: async callback => { await callback(); return { commitResult: true }; }, endSession: async () => { ended = true; } };
  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(User, 'updateOne', async (filter, change) => {
    assert.deepEqual(filter, { _id: 'owner' });
    assert.deepEqual(change, { $inc: { inventory_revision: 1 } });
    return { matchedCount: 1 };
  });
  const result = await transactional('createInventoryItem', async () => {
    const query = { session: value => assert.equal(value, session) };
    hooks[0].hook.call(query);
    const document = { $session: value => assert.equal(value, session) };
    hooks[1].hook.call(document);
    const options = {};
    hooks[2].hook.call(document, () => {}, options);
    assert.equal(options.session, session);
    return { title: 'Domain result' };
  })(null, {}, { userId: 'owner' });
  assert.deepEqual(result, { title: 'Domain result' });
  assert.equal(ended, true);
  hooks[0].hook.call({ session: () => assert.fail('Transaction leaked into another request') });
});

test('unsupported transactions fail explicitly and never execute the write resolver', async t => {
  let ended = false;
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async () => { throw Object.assign(new Error('Standalone'), { code: 20 }); },
    endSession: async () => { ended = true; },
  }));
  await assert.rejects(transactional('createInventoryItem', () => assert.fail('Unsafe fallback'))(null, {}, { userId: 'owner' }),
    error => error.extensions.code === 'CONFIGURATION_ERROR');
  assert.equal(ended, true);
});
