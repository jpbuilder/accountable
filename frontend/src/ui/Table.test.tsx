import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Order } from '../api';
import { DataTable, TableLink, useListState, type Column } from './Table';

interface Row {
  id: number;
  name: string;
  industry: string;
}

const ROWS: Row[] = [
  { id: 1, name: 'Northgate Logistics', industry: 'Logistics' },
  { id: 2, name: 'Tern Software', industry: 'Software' },
];

const COLUMNS: Column<Row>[] = [
  { id: 'name', header: 'Name', sortKey: 'name', cell: (row) => row.name },
  { id: 'industry', header: 'Industry', sortKey: 'industry', cell: (row) => row.industry },
  { id: 'note', header: 'Note', cell: () => 'x' },
];

function Harness({ onEdit = vi.fn(), onDelete = vi.fn() }) {
  const list = useListState({ sort: 'name' });
  const location = useLocation();
  return (
    <>
      <DataTable
        caption="Organizations"
        rows={ROWS}
        columns={COLUMNS}
        sort={list.sort}
        order={list.order}
        onSort={list.toggleSort}
        onEdit={onEdit}
        onDelete={onDelete}
        empty="None"
      />
      <output data-testid="search">{location.search}</output>
    </>
  );
}

function renderHarness(props = {}) {
  return render(
    <MemoryRouter initialEntries={['/organizations']}>
      <Harness {...props} />
    </MemoryRouter>,
  );
}

describe('DataTable (R7)', () => {
  it('headings set aria-sort', () => {
    renderHarness();
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByRole('columnheader', { name: /Industry/ })).toHaveAttribute('aria-sort', 'none');
    expect(screen.getByRole('columnheader', { name: 'Note' })).not.toHaveAttribute('aria-sort');
  });

  it('the first click sorts, the second reverses', async () => {
    const user = userEvent.setup();
    renderHarness();
    const industry = () => screen.getByRole('columnheader', { name: /Industry/ });
    await user.click(within(industry()).getByRole('button'));
    expect(industry()).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'none');
    expect(screen.getByTestId('search')).toHaveTextContent('sort=industry&order=asc');
    await user.click(within(industry()).getByRole('button'));
    expect(industry()).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getByTestId('search')).toHaveTextContent('order=desc');
  });

  it('sorts from the keyboard', async () => {
    const user = userEvent.setup();
    renderHarness();
    const button = within(screen.getByRole('columnheader', { name: /Name/ })).getByRole('button');
    button.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'descending');
  });

  it('each Edit and Delete button names its record', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    renderHarness({ onEdit, onDelete });
    await user.click(screen.getByRole('button', { name: 'Edit Tern Software' }));
    expect(onEdit).toHaveBeenCalledWith(ROWS[1]);
    await user.click(screen.getByRole('button', { name: 'Delete Northgate Logistics' }));
    expect(onDelete).toHaveBeenCalledWith(ROWS[0]);
  });

  it('opens a row link inside the app', async () => {
    const user = userEvent.setup();
    function Linked() {
      const location = useLocation();
      return (
        <>
          <DataTable
            caption="x"
            rows={ROWS}
            columns={[{ id: 'name', header: 'Name', cell: (row) => <TableLink to={`/organizations/${row.id}`}>{row.name}</TableLink> }]}
            sort="name"
            order="asc"
            onSort={vi.fn()}
            onEdit={vi.fn()}
            onDelete={vi.fn()}
            empty="None"
          />
          <output data-testid="path">{location.pathname}</output>
        </>
      );
    }
    render(
      <MemoryRouter initialEntries={['/organizations']}>
        <Linked />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Tern Software' });
    expect(link).toHaveAttribute('href', '/organizations/2');
    await user.click(link);
    expect(screen.getByTestId('path')).toHaveTextContent('/organizations/2');
  });

  it('shows the empty message', () => {
    function Empty() {
      const [order] = useState<Order>('asc');
      return (
        <DataTable caption="x" rows={[] as Row[]} columns={COLUMNS} sort="name" order={order} onSort={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} empty="No organizations yet." />
      );
    }
    render(
      <MemoryRouter>
        <Empty />
      </MemoryRouter>,
    );
    expect(screen.getByText('No organizations yet.')).toBeInTheDocument();
  });
});
