import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState, type VisibilityState } from '@tanstack/react-table';
import { useState, type ReactNode } from 'react';

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  rowClass?: (row: T) => string;
  onRowClick?: (row: T) => void;
  initialSort?: SortingState;
  footer?: ReactNode;
  columnToggle?: boolean;
  label: string;
  initialHidden?: VisibilityState;
}

/** Spreadsheet-style table: every column sorts; optional column visibility toggles. */
export function DataTable<T>({ data, columns, rowClass, onRowClick, initialSort = [], footer, columnToggle, label, initialHidden = {} }: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const [visibility, setVisibility] = useState<VisibilityState>(initialHidden);
  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility: visibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  return (
    <div className="stack">
      {columnToggle && (
        <details>
          <summary className="small ink2">Columns</summary>
          <div className="row small" style={{ marginTop: 6 }}>
            {table.getAllLeafColumns().map((col) => (
              <label key={col.id} className="row" style={{ gap: 4 }}>
                <input type="checkbox" checked={col.getIsVisible()} onChange={col.getToggleVisibilityHandler()} />
                {typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id}
              </label>
            ))}
          </div>
        </details>
      )}
      <div className="table-wrap">
        <table className="data" aria-label={label}>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  const meta = h.column.columnDef.meta as { num?: boolean } | undefined;
                  return (
                    <th
                      key={h.id}
                      className={`${h.column.getCanSort() ? 'sortable' : ''} ${meta?.num ? 'num' : ''}`}
                      onClick={h.column.getToggleSortingHandler()}
                      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none'}
                      tabIndex={h.column.getCanSort() ? 0 : -1}
                      onKeyDown={(e) => { if (e.key === 'Enter') h.column.toggleSorting(); }}
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {sort === 'asc' ? ' ▲' : sort === 'desc' ? ' ▼' : ''}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr
                key={r.id}
                className={`${rowClass?.(r.original) ?? ''} ${onRowClick ? 'click' : ''}`}
                onClick={onRowClick ? () => onRowClick(r.original) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(r.original); } : undefined}
              >
                {r.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta as { num?: boolean } | undefined;
                  return <td key={cell.id} className={meta?.num ? 'num' : ''}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>;
                })}
              </tr>
            ))}
          </tbody>
          {footer && <tfoot><tr><td colSpan={table.getVisibleLeafColumns().length}>{footer}</td></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
