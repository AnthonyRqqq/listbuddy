import ActionBar from "./ActionButtons/ActionBar";

export default function ItemActionBar({ data, listId, refetch }) {
  const fields = {
    title: {
      label: "Name",
      required: true,
    },
    quantity: {
      label: "Quantity",
      required: true,
      value: 0,
    },
  };



  return (
    <ActionBar
      data={data}
      table="Item"
      refetch={refetch}
      createFields={fields}
      categoryId={listId}
      showCreate
      showDelete={false}
      showExpand={false}
      showEdit={false}
    />
  );
}
