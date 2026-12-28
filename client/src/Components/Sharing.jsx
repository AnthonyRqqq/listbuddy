import { useState } from 'react';
import { useApolloClient, useQuery } from '@apollo/client/react';
import { Dialog } from 'primereact/dialog';
import { CATEGORY_SHARES, SET_SHARE, REMOVE_SHARE, SET_MEMBERSHIP, categoryPath } from '../lib/inventory';

export function SharingDialog({ category, onClose }) {
  const client = useApolloClient();
  const { data, loading, error: queryError, refetch } = useQuery(CATEGORY_SHARES, { variables: { categoryId: category._id }, fetchPolicy: 'no-cache' });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change(mutation, variables) {
    setBusy(true); setError('');
    try {
      await client.mutate({ mutation, variables: { categoryId: category._id, ...variables } });
      setEmail('');
      await refetch();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <Dialog visible header={`Share ${category.title}`} onHide={() => { if (!busy) onClose(); }} style={{ width: 'min(40rem, 95vw)' }}>
    <p>Children inherit access. A direct grant can strengthen inherited access. Removing a direct grant does not remove access inherited from a parent.</p>
    {(error || queryError) && <p role="alert">{error || queryError.message}</p>}
    {loading && <p role="status">Loading shares…</p>}
    <ul>{data?.categoryShares.map(grant => <li key={grant.user_id}>
      {grant.email} — {grant.role} <button disabled={busy} onClick={() => change(REMOVE_SHARE, { userId: grant.user_id })} aria-label={`Remove access for ${grant.email}`}>Remove direct access</button>
    </li>)}</ul>
    {!loading && data?.categoryShares.length === 0 && <p>No direct shares.</p>}
    <form className="inventory-form" onSubmit={event => { event.preventDefault(); change(SET_SHARE, { email, role }); }}>
      <fieldset disabled={busy}>
        <label>Registered email<input type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label htmlFor="share-role">Role</label><select id="share-role" value={role} onChange={event => setRole(event.target.value)}>
          <option value="viewer">Viewer</option><option value="editor">Editor</option>
        </select>
        <p>Use the same email to change an existing direct role.</p>
        <button type="submit">Save access</button>
      </fieldset>
    </form>
  </Dialog>;
}

export function MembershipDialog({ item, categories, onClose, onSaved }) {
  const client = useApolloClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change(categoryId, linked) {
    setBusy(true); setError('');
    try {
      await client.mutate({ mutation: SET_MEMBERSHIP, variables: { id: item._id, categoryId, linked, expected_version: item.version } });
      await onSaved();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <Dialog visible header={`Memberships for ${item.title}`} onHide={() => { if (!busy) onClose(); }} style={{ width: 'min(40rem, 95vw)' }}>
    <p>Only categories you can edit are listed. Hidden memberships are preserved. Removing your last access path may remove this item from your view.</p>
    {error && <p role="alert">{error} Close and refresh inventory before retrying a stale change.</p>}
    <ul>{categories.filter(category => category.effective_role === 'editor').map(category => {
      const linked = item.category_ids.includes(category._id);
      return <li key={category._id}>{categoryPath(category, categories)} <button disabled={busy || Boolean(error)} onClick={() => change(category._id, !linked)}>
        {linked ? 'Unlink' : 'Link'} {category.title}
      </button></li>;
    })}</ul>
  </Dialog>;
}
