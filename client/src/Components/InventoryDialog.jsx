import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';

// These dialogs unmount on close, before PrimeReact's exit transition can
// restore focus. Keep the opener, or use the inventory heading if it was deleted.
export default function InventoryDialog(props) {
  const [opener] = useState(() => document.activeElement);
  useEffect(() => () => {
    requestAnimationFrame(() => {
      const target = opener?.isConnected ? opener : document.querySelector('[data-inventory-heading]');
      target?.focus();
    });
  }, [opener]);
  return <Dialog {...props} />;
}
