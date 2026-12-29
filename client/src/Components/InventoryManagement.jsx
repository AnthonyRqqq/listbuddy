import { useState } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { Dialog } from 'primereact/dialog';
import { gql } from '@apollo/client';
import { categoryPath } from '../lib/inventory';

const MOVE = gql`mutation MoveCategory($id: ID!, $parent_category_id: ID, $expected_version: Int!) {
  moveInventoryCategory(id: $id, parent_category_id: $parent_category_id, expected_version: $expected_version)
}`;
const DELETE = {
  category: gql`mutation DeleteCategory($id: ID!, $expected_version: Int!) { deleteInventoryCategory(id: $id, expected_version: $expected_version) }`,
  item: gql`mutation DeleteItem($id: ID!, $expected_version: Int!) { deleteInventoryItem(id: $id, expected_version: $expected_version) }`,
  location: gql`mutation DeleteLocation($id: ID!, $expected_version: Int!) { deleteInventoryLocation(id: $id, expected_version: $expected_version) }`,
};

export default function InventoryManagement({ action, categories, onClose, onSaved }) {
  const client = useApolloClient();
  const [parent, setParent] = useState(action.record.parent_category_id || '');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const moving = action.operation === 'move';
  const excluded = new Set([action.record._id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const category of categories) if (excluded.has(category.parent_category_id) && !excluded.has(category._id)) {
      excluded.add(category._id); changed = true;
    }
  }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await client.mutate({ mutation: moving ? MOVE : DELETE[action.kind], variables: {
        id: action.record._id, expected_version: action.record.version,
        ...(moving ? { parent_category_id: parent || null } : {}),
      } });
      await onSaved();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <Dialog visible header={`${moving ? 'Move' : 'Delete'} ${action.record.title}`} onHide={() => { if (!busy) onClose(); }} style={{ width: 'min(40rem, 95vw)' }}>
    <form className="inventory-form" onSubmit={submit}>
      {error && <p role="alert">{error} Close and refresh inventory before retrying a stale change.</p>}
      <fieldset disabled={busy}>
        {moving ? <>
          <p>Moving this category also changes inherited access for its descendants and items.</p>
          <label htmlFor="move-parent">New parent category</label><select id="move-parent" value={parent} onChange={event => setParent(event.target.value)}>
            <option value="">No parent</option>{categories.filter(category => !excluded.has(category._id)).map(category =>
              <option key={category._id} value={category._id}>{categoryPath(category, categories)}</option>)}
          </select>
        </> : <>
          <p>{action.kind === 'item' ? 'This permanently deletes the item and all its stock from every category. To keep the item, unlink its memberships instead.'
            : action.kind === 'category' ? 'The category must have no children or item memberships. Its direct sharing grants will also be removed.'
              : 'The location must not be referenced by stock or earlier records.'}</p>
          <label className="inventory-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />I understand this deletion is permanent.</label>
        </>}
        <div className="inventory-actions"><button type="submit" disabled={!moving && !confirmed}>{moving ? 'Move category' : 'Delete permanently'}</button>
          <button type="button" onClick={onClose}>Cancel</button></div>
      </fieldset>
    </form>
  </Dialog>;
}
