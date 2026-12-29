const { AsyncLocalStorage } = require('node:async_hooks');
const mongoose = require('mongoose');
const { GraphQLError } = require('graphql');
const scope = new AsyncLocalStorage();

// Installed before model compilation. All queries, including validation lookups,
// use the request's transaction. Direct fixture/admin writes remain outside it.
function sessionPlugin(schema) {
  schema.pre(/^(find|count|update|delete|replace)/, function () {
    const session = scope.getStore();
    if (session) this.session(session);
  });
  schema.pre('validate', function () {
    const session = scope.getStore();
    if (session) this.$session(session);
  });
  schema.pre('save', function (next, options) {
    const session = scope.getStore();
    if (session) { this.$session(session); options.session = session; }
    next();
  });
}

function transactional(name, resolver) {
  return async (parent, args, context) => {
    const { User, Item } = require('../models');
    const { requireOwner } = require('./inventory');
    const actor = await requireOwner(context);
    let owner = actor;
    if (['updateItemContents', 'setItemCategoryMembership'].includes(name)) {
      const target = await Item.findById(args.id).select('primary_user');
      if (!target?.primary_user) throw new Error('Record not found or unavailable.');
      owner = target.primary_user;
    }
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(() => scope.run(session, async () => {
        // First operation establishes a shared write-conflict point before reads.
        const lock = await User.updateOne({ _id: owner }, { $inc: { inventory_revision: 1 } });
        if (!lock.matchedCount) throw new Error('Record not found or unavailable.');
        result = await resolver(parent, args, context);
      }), { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 10000 });
      return result;
    } catch (error) {
      if (error.code === 20 || error.codeName === 'IllegalOperation') {
        throw new GraphQLError('Inventory writes require MongoDB replica-set or sharded-cluster transaction support.', { extensions: { code: 'CONFIGURATION_ERROR' } });
      }
      throw error;
    } finally { await session.endSession(); }
  };
}
module.exports = { sessionPlugin, transactional };
