const path = require('node:path');
const { spawn } = require('node:child_process');
process.env.MONGOMS_DOWNLOAD_DIR = path.join(__dirname, '../node_modules/.cache/mongodb-binaries');
const { MongoMemoryReplSet, MongoMemoryServer } = require('mongodb-memory-server');

function childTest(script, uri) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, script)], {
      env: { ...process.env, MONGO_URI: uri }, stdio: 'inherit', windowsHide: true,
    });
    child.on('error', reject); child.on('exit', code => resolve(code ?? 1));
  });
}

async function run() {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger', spawn: { windowsHide: true } } });
  try {
    process.exitCode = await childTest('smoke.cjs', replica.getUri());
  } finally { await replica.stop(); }
  if (process.exitCode) return;
  const standalone = await MongoMemoryServer.create({ spawn: { windowsHide: true } });
  try { process.exitCode = await childTest('standalone-smoke.cjs', standalone.getUri()); }
  finally { await standalone.stop(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
