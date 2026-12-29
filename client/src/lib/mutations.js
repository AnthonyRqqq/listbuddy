import { gql } from "@apollo/client";

export const LOGIN = gql`
  mutation login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      token
      user {
        _id
        email
        items {
          _id
          title
        }
        categories {
          _id
          title
        }
      }
    }
  }
`;

export const CREATE_USER = gql`
  mutation createUser($email: String!, $password: String!) {
    createUser(email: $email, password: $password) {
      token
      user {
        _id
        email
        items {
          _id
          title
        }
        categories {
          _id
          title
        }
      }
    }
  }
`;

export const CREATE_LEGACY_CATEGORY = gql`
  mutation createLegacyCategory($title: String!) {
    createLegacyCategory(title: $title) { _id title }
  }
`;
export const CREATE_LEGACY_ITEM = gql`
  mutation createLegacyItem($title: String!, $quantity: Int!, $category_id: ID!) {
    createLegacyItem(title: $title, quantity: $quantity, category_id: $category_id) { _id title quantity }
  }
`;
export const DELETE_LEGACY_CATEGORY = gql`
  mutation deleteLegacyCategory($id: ID!) { deleteLegacyCategory(id: $id) }
`;
export const DELETE_LEGACY_ITEM = gql`
  mutation deleteLegacyItem($id: ID!) { deleteLegacyItem(id: $id) }
`;
