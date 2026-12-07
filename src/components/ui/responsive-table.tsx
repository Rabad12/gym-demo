import * as React from "react";

export interface TableColumn<T> {
  key: string;
  header: string;
  isRowHeader?: boolean;
  render: (row: T) => React.ReactNode;
}

export function ResponsiveTable<T>({
  caption,
  captionId,
  columns,
  rows,
  getRowKey,
  emptyMessage = "Belum ada data.",
}: {
  caption: string;
  captionId: string;
  columns: TableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  emptyMessage?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="gym-table-wrapper"
    >
      <table className="gym-table">
        <caption
          id={captionId}
          className="px-4 py-3 text-left text-sm font-semibold text-slate-700 bg-slate-50 border-b border-slate-200"
        >
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col">
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)}>
              {columns.map((col) =>
                col.isRowHeader ? (
                  <th key={col.key} scope="row">
                    {col.render(row)}
                  </th>
                ) : (
                  <td key={col.key} data-label={col.header}>
                    {col.render(row)}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
