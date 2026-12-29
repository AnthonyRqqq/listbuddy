import { Button } from "primereact/button";
import { useMutation } from "@apollo/client/react";
import { DELETE_LEGACY_CATEGORY, DELETE_LEGACY_ITEM } from "../../lib/mutations";
import ConfirmDialog from "./ConfirmDialog";
import { useState } from "react";

export default function DeleteButton({ table, recordId, recordName, refetch }) {
  const [show, setShow] = useState(false);
  const [deleteRecord] = useMutation(table === "Category" ? DELETE_LEGACY_CATEGORY : DELETE_LEGACY_ITEM);
  const variables = { id: recordId };

  return (
    <>
      <ConfirmDialog
        show={show}
        onHide={() => setShow(false)}
        title={`Delete Record`}
        confirmText={() => {
          return (
            <div className="d-flex flex-column justify-content-center flex-wrap text-center">
              <div className="py-1">Are you sure you want to delete "{recordName}"?</div>
              <div className="py-1">Lists must be empty before deletion. Deleting an item removes it from all earlier lists.</div>
              <div className="py-1 bold underline">This action cannot be undone.</div>
            </div>
          )
        }}
        variables={variables}
        method={deleteRecord}
        onSuccess={() => {
          setShow(false);
          refetch();
        }}
        setShow={setShow}
      />

      <Button
        aria-label={`Delete ${recordName}`}
        icon="pi pi-trash"
        onClick={() => {
          setShow(true);
        }}
        rounded
        className="sm-button"
        size="small"
      />
    </>
  );
}
