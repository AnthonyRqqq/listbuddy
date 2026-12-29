import { gql } from '@apollo/client';

export const INVENTORY = gql`query MyInventory {
  myInventory {
    categories { _id title parent_category_id version }
    locations { _id title version }
    items { _id title version category_ids stock_entries { _id quantity unit location_id } stock_totals { quantity unit } }
    totals { quantity unit }
    legacy_item_count legacy_category_count
  }
}`;
export const CREATE_CATEGORY = gql`mutation CreateCategory($input: InventoryCategoryInput!) {
  createInventoryCategory(input: $input) { _id }
}`;
export const CREATE_LOCATION = gql`mutation CreateLocation($title: String!) {
  createInventoryLocation(title: $title) { _id }
}`;
export const RENAME_LOCATION = gql`mutation RenameLocation($id: ID!, $expected_version: Int!, $title: String!) {
  renameInventoryLocation(id: $id, expected_version: $expected_version, title: $title) { _id title }
}`;
export const CREATE_ITEM = gql`mutation CreateItem($input: InventoryItemInput!) {
  createInventoryItem(input: $input) { _id }
}`;
export const REPLACE_ITEM = gql`mutation ReplaceItem($id: ID!, $expected_version: Int!, $input: InventoryItemInput!) {
  replaceInventoryItem(id: $id, expected_version: $expected_version, input: $input) { _id version }
}`;

export const SHARED_INVENTORY = gql`query SharedInventory {
  myInventory: sharedInventory {
    categories { _id title parent_category_id effective_role }
    locations { _id title }
    items { _id title version category_ids effective_role stock_entries { _id quantity unit location_id } stock_totals { quantity unit } }
    totals { quantity unit }
    legacy_item_count legacy_category_count
  }
}`;
export const UPDATE_CONTENTS = gql`mutation UpdateContents($id: ID!, $expected_version: Int!, $input: ItemContentsInput!) {
  updateItemContents(id: $id, expected_version: $expected_version, input: $input) { _id version }
}`;
export const CATEGORY_SHARES = gql`query CategoryShares($categoryId: ID!) {
  categoryShares(categoryId: $categoryId) { user_id email role }
}`;
export const SET_SHARE = gql`mutation SetShare($categoryId: ID!, $email: String!, $role: ShareRole!) {
  setCategoryShare(categoryId: $categoryId, email: $email, role: $role)
}`;
export const REMOVE_SHARE = gql`mutation RemoveShare($categoryId: ID!, $userId: ID!) {
  removeCategoryShare(categoryId: $categoryId, userId: $userId)
}`;
export const SET_MEMBERSHIP = gql`mutation SetMembership($id: ID!, $categoryId: ID!, $linked: Boolean!, $expected_version: Int!) {
  setItemCategoryMembership(id: $id, categoryId: $categoryId, linked: $linked, expected_version: $expected_version) { _id version }
}`;

export function categoryPath(category, categories) {
  const names = [];
  const seen = new Set();
  let current = category;
  while (current && !seen.has(current._id)) {
    seen.add(current._id);
    names.unshift(current.title);
    current = categories.find(candidate => candidate._id === current.parent_category_id);
  }
  return names.join(' / ');
}
