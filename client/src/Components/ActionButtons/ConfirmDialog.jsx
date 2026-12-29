import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { useState } from "react";

export default function ConfirmDialog({
  onHide = () => {},
  onShow = () => {},
  method,
  show = true,
  setShow,
  title,
  submitLabel,
  cancelLabel,
  confirmText,
  variables,
  onSuccess = () => {},
  onError = () => {},
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data, errors } = await method({
        variables,
      });

      if (errors && errors.length) throw errors[0];
      onSuccess(data);
    } catch (e) {
      setError(e.message || 'Could not delete. Please try again.');
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog visible={show} header={title} onShow={() => { setError(''); onShow(); }} onHide={() => !busy && onHide()} style={{ maxWidth: '95vw' }}>
      {error && <p role="alert">{error}</p>}
      {confirmText && (
        <div className="justify-content-center d-flex pb-2">
          {typeof confirmText === "function" ? confirmText() : confirmText}
        </div>
      )}

      <div className="justify-content-center d-flex">
        <Button disabled={busy} onClick={handleFormSubmit} className="my-1 mx-1" rounded>
          {submitLabel || "Submit"}
        </Button>
        <Button disabled={busy} onClick={() => setShow(false)} className="my-1 mx-1" rounded>
          {cancelLabel || "Nevermind"}
        </Button>
      </div>
    </Dialog>
  );
}
