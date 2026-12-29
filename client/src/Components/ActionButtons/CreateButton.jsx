import { Button } from "primereact/button";
import { useMutation } from "@apollo/client/react";
import { CREATE_LEGACY_CATEGORY, CREATE_LEGACY_ITEM } from "../../lib/mutations";
import ActionDialog from "./ActionDialog";
import { useState } from "react";

export default function CreateButton({
  table,
  tableName,
  refetch,
  fields,
  categoryId
}) {
  const [show, setShow] = useState(false);
  const [createRecord] = useMutation(table === "Category" ? CREATE_LEGACY_CATEGORY : CREATE_LEGACY_ITEM)

  return (
    <>
      {show && (
        <ActionDialog
          title={`Create ${tableName || table}`}
          onHide={() => setShow(false)}
          onSuccess={() => {
            setShow(false);
            refetch();
          }}
          fields={fields}
          method={createRecord}
          table={table}
          categoryId={categoryId}
        />
      )}

      <Button
        onClick={() => {
          setShow(true);
        }}
        aria-label={`Create ${tableName || table}`}
        icon="pi pi-plus"
        rounded
        className="sm-button"
        size="small"
      />
    </>
  );
}
