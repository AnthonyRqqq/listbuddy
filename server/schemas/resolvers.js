const { signToken, AuthenticationError } = require("../utils/auth");
const { Category, Item, User } = require("../models");
const { quantityString, stockTotals } = require('../utils/quantities');
const { requireOwner, mutations: inventoryMutations, myInventory } = require('../utils/inventory');
const sharing = require('../utils/sharing');


const resolvers = {
  Category: {
    uses_inventory_model: category => category.parent_category !== undefined,
    parent_category_id: category => category.parent_category || null,
    child_categories: async category => category.parent_category === undefined ? null : Category.find({
      parent_category: category._id, primary_user: category.primary_user,
    }),
    member_items: async category => Item.find({ category_ids: category._id, primary_user: category.primary_user }),
  },
  Item: {
    version: item => item.__v ?? 0,
    stock_totals: item => item.stock_entries == null ? null : stockTotals([item]),
  },
  StockEntry: {
    quantity: entry => quantityString(entry.quantity),
    location_id: entry => entry.location?._id || entry.location || null,
  },
  Query: {
    sharedInventory: sharing.sharedInventory,
    categoryShares: sharing.categoryShares,
    myInventory,
    userById: async (__, { id }) => {
      try {
        return await User.findOne({ _id: id })
          .populate({ path: "items" })
          .populate({ path: "categories" });
      } catch (e) {
        console.error("Error finding user by id: ", e);
        throw new Error("Error finding user by id.");
      }
    },
    categoryById: async (__, { id }) => {
      try {
        return await Category.findOne({ _id: id })
          .populate({ path: "subcategory" })
          .populate({ path: "items" });
      } catch (e) {
        console.error("Error finding by ID", e);
        throw new Error("Error finding by ID");
      }
    },
    allCategories: async (__, { user_id }) => {
      try {
        const data = await Category.find({
          $or: [{ primary_user: user_id }, { shared_users: user_id }],
        })
          .populate({ path: "subcategory" })
          .populate({ path: "items" });

        return data;
      } catch (e) {
        console.error("Error finding categories", e);
        throw new Error("Error finding categories");
      }
    },
    itemById: async (__, { id }) => {
      try {
        return await Item.findOne({ _id: id }).populate({
          path: "related_items",
        });
      } catch (e) {
        console.error("Error finding by ID", e);
        throw new Error("Error finding by ID");
      }
    },
  },
  Mutation: {
    ...require('../utils/inventoryManagement').mutations,
    ...sharing.mutations,
    ...inventoryMutations,
    createUser: async (parent, { email, password }) => {
      try {
        const user = await User.create({ email: email, password: password });
        const token = signToken(user);
        return { token, user };
      } catch (err) {
        console.error("Error creating user: ", err);
        throw new Error("Could not create user.");
      }
    },

    login: async (parent, { email, password }) => {
      try {
        // Checks for valid user
        const user = await User.findOne({ email });
        if (!user) throw AuthenticationError;

        // Checks for valid password
        const validPassword = await user.isValidPassword(password);
        if (!validPassword) throw AuthenticationError;

        const token = signToken(user);
        return { token, user };
      } catch (err) {
        console.error("Error logging in :", err);
        throw new Error("Could not log in.");
      }
    },

    ...require('../utils/legacyMutations').mutations,
  },
};

// Authenticate legacy entry points before their existing resolver executes.
// Legacy graph reads remain owner-only; collaborator reads use sharedInventory.
for (const [name, Model] of [['categoryById', Category], ['itemById', Item]]) {
  const original = resolvers.Query[name];
  resolvers.Query[name] = async (parent, args, context) => {
    const owner = await requireOwner(context);
    if (!await Model.exists({ _id: args.id, primary_user: owner })) {
      throw new Error('Record not found or unavailable.');
    }
    return original(parent, args, context);
  };
}
const originalUserQuery = resolvers.Query.userById;
resolvers.Query.userById = async (parent, args, context) => {
  const owner = await requireOwner(context);
  if (String(args.id) !== String(owner)) throw new Error('Record not found or unavailable.');
  return originalUserQuery(parent, args, context);
};
resolvers.Query.allCategories = async (_, { user_id }, context) => {
  const owner = await requireOwner(context);
  if (String(user_id) !== String(owner)) throw new Error('Record not found or unavailable.');
  return Category.find({ primary_user: owner }).populate('subcategory').populate('items');
};

require('../utils/legacyAccess').installLegacyAccess(resolvers);
const { transactional } = require('../utils/inventoryTransaction');
for (const name of Object.keys(resolvers.Mutation)) {
  if (!['login', 'createUser'].includes(name)) {
    resolvers.Mutation[name] = transactional(name, resolvers.Mutation[name]);
  }
}
module.exports = resolvers;
