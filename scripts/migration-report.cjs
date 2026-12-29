const { reportMigration } = require('../server/utils/migration');

try {
  const { snapshot, decisions } = require('./migration-input.cjs')('migration:report');
  const report = reportMigration(snapshot, decisions);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (!report.ready) process.exitCode = 2;
} catch (error) { console.error(error.message); process.exitCode = 1; }
