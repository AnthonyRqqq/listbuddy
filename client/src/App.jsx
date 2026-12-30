import { useState, useSyncExternalStore } from "react";
import authService from "./lib/auth";
import { Outlet } from "react-router-dom";
import { ApolloClient, InMemoryCache, HttpLink } from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { setContext } from '@apollo/client/link/context';
import auth from './lib/auth';
import Nav from "./Components/Nav";

import "./App.css";

const client = new ApolloClient({
  link: setContext((_, { headers }) => ({
    headers: { ...headers, authorization: auth.loggedIn() ? `Bearer ${auth.getToken()}` : '' },
  })).concat(new HttpLink({ uri: import.meta.env.VITE_GRAPHQL_URL || "/graphql" })),
  cache: new InMemoryCache(),
});

const subscribe = callback => {
  window.addEventListener('listbuddy-auth', callback);
  window.addEventListener('storage', callback);
  return () => { window.removeEventListener('listbuddy-auth', callback); window.removeEventListener('storage', callback); };
};
export default function App() {
  const [account, setAccount] = useState(null);
  useSyncExternalStore(subscribe, () => authService.getToken());

  return (
    // ApolloProvider wrapper enables access to ApolloClient from anywhere in program
    <ApolloProvider client={client}>
      <header className="header">
        <Nav account={account} setAccount={setAccount} />
      </header>

      <main className="main">
        <Outlet context={{ openAccount: setAccount }} />
      </main>
    </ApolloProvider>
  );
}
