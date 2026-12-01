// The shared table (R7): TanStack Table for display, sortable headings with aria-sort, and named
// Edit and Delete buttons on each row. The server does the sorting and searching (decision 10).
// SearchBox and FilterTabs sit above it, and useListState keeps the settings in the address.

import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import type { Order } from '../api';

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** The server's sort key. Leave out for a heading that does not sort. */
  sortKey?: string;
  numeric?: boolean;
}

interface DataTableProps<T extends { id: number; name: string }> {
  caption: string;
  rows: T[];
  columns: Column<T>[];
  sort: string;
  order: Order;
  onSort: (sortKey: string) => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  empty: string;
}

const features = tableFeatures({});

export function DataTable<T extends { id: number; name: string }>({
  caption,
  rows,
  columns,
  sort,
  order,
  onSort,
  onEdit,
  onDelete,
  empty,
}: DataTableProps<T>) {
  const tableColumns = useMemo(() => {
    const helper = createColumnHelper<typeof features, T>();
    return helper.columns([
      ...columns.map((column) =>
        helper.display({
          id: column.id,
          header: column.header,
          cell: ({ row }) => column.cell(row.original),
        }),
      ),
      helper.display({
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => (
          <>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => onEdit(row.original)}
              aria-label={`Edit ${row.original.name}`}
            >
              Edit
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => onDelete(row.original)}
              aria-label={`Delete ${row.original.name}`}
            >
              Delete
            </button>
          </>
        ),
      }),
    ]);
  }, [columns, onEdit, onDelete]);

  const table = useTable({
    features,
    columns: tableColumns,
    data: rows,
    getRowId: (row) => String(row.id),
  });

  const byId = new Map(columns.map((column) => [column.id, column]));
  const navigate = useNavigate();

  // Cells use plain links (TableLink), and this one handler opens them inside the app. A table
  // of 1,000 rows then renders quickly (R22).
  function onClick(event: React.MouseEvent<HTMLTableElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-table-link]');
    if (!link) return;
    event.preventDefault();
    navigate(link.getAttribute('href')!);
  }

  return (
    <div className="panel table-panel">
      {/* One delegated handler per table routes clicks on the plain links in the cells, which keeps
          the 1,000-contact table fast (R22). The table itself is not interactive: the links are, and
          Enter on a link fires a click that reaches this handler. Approved by the owner. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <table className="data-table" onClick={onClick}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const column = byId.get(header.column.id);
                if (!column) {
                  return (
                    <th key={header.id} className="row-actions">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  );
                }
                const active = column.sortKey !== undefined && column.sortKey === sort;
                const ariaSort = active
                  ? order === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : column.sortKey
                    ? 'none'
                    : undefined;
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={ariaSort}
                    className={column.numeric ? 'num-col' : undefined}
                  >
                    {column.sortKey ? (
                      <button
                        type="button"
                        className="sort-button"
                        onClick={() => onSort(column.sortKey!)}
                      >
                        {column.header}
                        <span className="sort-mark" aria-hidden="true">
                          {active ? (order === 'asc' ? '▲' : '▼') : ''}
                        </span>
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length + 1} className="empty">
                {empty}
              </td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => (
              <tr key={row.id}>
                {row.getAllCells().map((cell) => {
                  const column = byId.get(cell.column.id);
                  const className = column
                    ? column.numeric
                      ? 'num-col'
                      : undefined
                    : 'row-actions';
                  return (
                    <td key={cell.id} className={className}>
                      <table.FlexRender cell={cell} />
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The search box keeps its own text, so fast typing is never overwritten, and passes it on after a
 * short pause. A change from elsewhere, such as the Back button, updates it when it is not in use.
 */
/** A link inside a table cell. DataTable opens it inside the app. */
export function TableLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} data-table-link="">
      {children}
    </a>
  );
}

export function SearchBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  // Only the typed text starts a search, so value and onChange are read through effect events.
  const isCurrent = useEffectEvent((typed: string) => typed === value);
  const passOn = useEffectEvent((typed: string) => onChange(typed));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (isCurrent(text)) return;
    timer.current = setTimeout(() => passOn(text), 150);
    return () => clearTimeout(timer.current);
  }, [text]);

  // Leaving the box (say, to click a result) passes the text on at once. Otherwise the pending
  // search could land after the click had opened a record, and take the page back to the list.
  function passOnNow() {
    clearTimeout(timer.current);
    if (text !== value) onChange(text);
  }

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(value);
  }, [value]);

  return (
    <div className="search" role="search">
      <label className="visually-hidden" htmlFor="table-search">
        {label}
      </label>
      <input
        ref={inputRef}
        id="table-search"
        type="search"
        placeholder={label}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={passOnNow}
        autoComplete="off"
      />
    </div>
  );
}

export interface FilterOption {
  value: string;
  label: string;
}

export function FilterTabs({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: FilterOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="filter-tabs" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export interface ListState {
  q: string;
  sort: string;
  order: Order;
  filter: string;
  setQ: (q: string) => void;
  /** The first click on a heading sorts by it; a second click reverses the order (R7). */
  toggleSort: (sortKey: string) => void;
  setFilter: (filter: string) => void;
}

/** Search, sort and filter settings, kept in the address so each table keeps its own state. */
export function useListState(defaults: {
  sort: string;
  order?: Order;
  filter?: string;
}): ListState {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const sort = params.get('sort') ?? defaults.sort;
  const order = (params.get('order') as Order | null) ?? defaults.order ?? 'asc';
  const filter = params.get('filter') ?? defaults.filter ?? 'all';

  // React Router hands each update the address of the last render, so two updates before the next
  // render (leaving the search box for a column heading, say) would undo each other. Each update
  // builds on the one before until the page draws again.
  const unrendered = useRef<URLSearchParams | null>(null);
  useEffect(() => {
    unrendered.current = null;
  }, [params]);

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(unrendered.current ?? params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    unrendered.current = next;
    setParams(next, { replace: true });
  }

  return {
    q,
    sort,
    order,
    filter,
    setQ: (value) => update({ q: value }),
    toggleSort: (sortKey) =>
      update(
        sortKey === sort
          ? { sort: sortKey, order: order === 'asc' ? 'desc' : 'asc' }
          : { sort: sortKey, order: 'asc' },
      ),
    setFilter: (value) => update({ filter: value === (defaults.filter ?? 'all') ? '' : value }),
  };
}
