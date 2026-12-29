const fs = require('node:fs');

module.exports = function readInput(command) {
  const args = process.argv.slice(2);
  const demo = args[0] === '--demo';
  if (!(demo && args.length === 1) && !(args[0] === '--input' && args[1] && (args.length === 2 || (args.length === 4 && args[2] === '--decisions' && args[3])))) {
    throw new Error(`Usage: npm run ${command} -- --demo | --input snapshot.json [--decisions decisions.json]`);
  }
  return {
    snapshot: demo ? require('../server/fixtures/migration')() : JSON.parse(fs.readFileSync(args[1], 'utf8')),
    decisions: args.length === 4 ? JSON.parse(fs.readFileSync(args[3], 'utf8')) : {},
  };
};
