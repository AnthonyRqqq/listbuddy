const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { startApolloServer } = require('../server/server');
const { User, Item } = require('../server/models');
const { signToken } = require('../server/utils/auth');
const dbName = `listbuddy_test_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
async function run() {
  const app = await startApolloServer({ port: 0, host: '127.0.0.1', databaseOptions: { dbName, autoCreate: false, autoIndex: false } });
  let ownsDatabase = false;
  try {
    assert.deepEqual(await app.db.db.listCollections().toArray(), []);
    ownsDatabase = true;
    const user = await User.create({ email: 'standalone@example.com', password: 'test-password' });
    const response = await fetch(`http://127.0.0.1:${app.listener.address().port}/graphql`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${signToken(user)}` },
      body: JSON.stringify({ query: 'mutation { createInventoryItem(input: { title: "Must not save", category_ids: [], stock_entries: [] }) { _id } }' }),
    });
    assert.equal((await response.json()).errors[0].extensions.code, 'CONFIGURATION_ERROR');
    assert.equal(await Item.countDocuments({}), 0);
    assert.equal((await User.findById(user._id)).inventory_revision, 0);
    console.log('PASS: standalone MongoDB rejects inventory writes with CONFIGURATION_ERROR and no partial data');
  } finally {
    await new Promise(resolve => app.listener.close(resolve));
    await app.server.stop();
    if (ownsDatabase && app.db.name === dbName) await app.db.dropDatabase();
    await app.db.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
