import { Button } from "primereact/button";
import { InputText } from "primereact/inputtext";
import { Dialog } from "primereact/dialog";
import { useId, useState } from "react";

export default function FormDialog({
  onHide = () => {},
  onShow = () => {},
  method,
  fields = {},
  show = true,
  title,
  submitLabel,
  onSuccess = () => {},
  onError = () => {},
  table,
  categoryId,
}) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitData, setSubmitData] = useState(() =>
    Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value ?? ""]))
  );

  const handleFormSubmit = async (e) => {
    e.preventDefault();

    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const variables = { title: submitData.title.trim() };
      if (!variables.title) throw new Error('Name is required.');
      if (table === 'Item') {
        if (!/^\d+$/.test(String(submitData.quantity)) || Number(submitData.quantity) > 2147483647) {
          throw new Error('Quantity must be a nonnegative whole number up to 2147483647.');
        }
        variables.quantity = Number(submitData.quantity);
        variables.category_id = categoryId;
      }
      const { data, errors } = await method({
        variables,
      });
      if (errors && errors.length) throw errors[0];
      onSuccess(data);
    } catch (e) {
      setError(e.message || 'Could not save. Please try again.');
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog visible={show} header={title} onShow={onShow} onHide={() => !busy && onHide()} style={{ maxWidth: '95vw' }}>
      <form onSubmit={handleFormSubmit} className="justify-content-center">
        {error && <p role="alert">{error}</p>}
        {Object.entries(fields).map(([key, field], idx) => {
          if (field.hidden) return null;

          return (
            <div key={key} className="d-flex">
              <label htmlFor={`${formId}-${key}`} className="justify-content-center align-self-center pe-2">
                {field.label}
              </label>
              <InputText
                id={`${formId}-${key}`}
                disabled={busy}
                key={idx}
                name={field.label}
                value={submitData[key]}
                onChange={(e) => {
                  const newVal = e.target.value;
                  setSubmitData((prev) => ({ ...prev, [key]: newVal }));
                }}
                minLength={field.minLength}
                maxLength={field.maxLength}
                required={field.required}
              />
            </div>
          );
        })}

        <div className="justify-content-center d-flex">
          <Button type="submit" disabled={busy} className="my-1" rounded>
            {submitLabel || "Submit"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
