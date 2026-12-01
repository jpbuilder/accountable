import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Order } from '../api';
import { DataTable, FilterTabs, SearchBox, TableLink, useListState, type Column } from './Table';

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
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(screen.getByRole('columnheader', { name: /Industry/ })).toHaveAttribute(
      'aria-sort',
      'none',
    );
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
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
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
            columns={[
              {
                id: 'name',
                header: 'Name',
                cell: (row) => <TableLink to={`/organizations/${row.id}`}>{row.name}</TableLink>,
              },
            ]}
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
        <DataTable
          caption="x"
          rows={[] as Row[]}
          columns={COLUMNS}
          sort="name"
          order={order}
          onSort={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          empty="No organizations yet."
        />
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

describe('DataTable links and numbers (R7, R22)', () => {
  function Linked() {
    const location = useLocation();
    return (
      <>
        <DataTable
          caption="Deals"
          rows={ROWS}
          columns={[
            {
              id: 'name',
              header: 'Name',
              cell: (row) => <TableLink to={`/organizations/${row.id}`}>{row.name}</TableLink>,
            },
            { id: 'value', header: 'Value', numeric: true, cell: (row) => row.id * 100 },
          ]}
          sort="name"
          order="desc"
          onSort={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          empty="None"
        />
        <output data-testid="path">{location.pathname}</output>
      </>
    );
  }

  function renderLinked() {
    return render(
      <MemoryRouter initialEntries={['/organizations']}>
        <Linked />
      </MemoryRouter>,
    );
  }

  it('right-aligns numeric columns and leaves an unsorted heading as text', () => {
    renderLinked();
    expect(screen.getByRole('columnheader', { name: 'Value' })).toHaveClass('num-col');
    expect(screen.getByRole('cell', { name: '200' })).toHaveClass('num-col');
    expect(screen.getByRole('columnheader', { name: 'Name' })).not.toHaveAttribute('aria-sort');
  });

  it('leaves a modified click, or a click outside a link, to the browser', async () => {
    const user = userEvent.setup();
    renderLinked();
    const link = screen.getByRole('link', { name: 'Tern Software' });
    // A ctrl-click opens a new tab in a browser, so the app does not navigate.
    const clicks: boolean[] = [];
    link.addEventListener('click', (event) => {
      clicks.push(event.defaultPrevented);
      event.preventDefault(); // jsdom does not navigate; keep the test page in place
    });
    await user.keyboard('{Control>}');
    await user.click(link);
    await user.keyboard('{/Control}');
    expect(screen.getByTestId('path')).toHaveTextContent('/organizations');
    expect(screen.getByTestId('path')).not.toHaveTextContent('/organizations/2');
    await user.click(screen.getByRole('cell', { name: '100' }));
    expect(screen.getByTestId('path')).toHaveTextContent(/^\/organizations$/);
    expect(clicks).toEqual([false]);
  });

  it('opens a link from the keyboard', async () => {
    const user = userEvent.setup();
    renderLinked();
    screen.getByRole('link', { name: 'Northgate Logistics' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('path')).toHaveTextContent('/organizations/1');
  });
});

describe('SearchBox', () => {
  it('passes the typed text on after a short pause, once', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SearchBox label="Search contacts" value="" onChange={onChange} />);
    await user.type(screen.getByRole('searchbox', { name: 'Search contacts' }), 'pri');
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('pri'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('takes a change from elsewhere when not in use, but never overwrites typing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<SearchBox label="Search" value="ada" onChange={onChange} />);
    const box = screen.getByRole('searchbox', { name: 'Search' });
    expect(box).toHaveValue('ada');
    // The Back button, say, changes the address while the box is not focused.
    rerender(<SearchBox label="Search" value="bo" onChange={onChange} />);
    expect(box).toHaveValue('bo');
    await user.type(box, 'b');
    rerender(<SearchBox label="Search" value="zz" onChange={onChange} />);
    expect(box).toHaveValue('bob');
  });

  it('passes the text on at once when it loses focus, and not again after the pause', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <SearchBox label="Search" value="" onChange={onChange} />
        <button type="button">Elsewhere</button>
      </>,
    );
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'pri');
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('pri');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not search again when the text matches the current search', async () => {
    const onChange = vi.fn();
    render(<SearchBox label="Search" value="ada" onChange={onChange} />);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('FilterTabs and useListState (R7)', () => {
  function Lists() {
    const list = useListState({ sort: 'name', filter: 'all' });
    const location = useLocation();
    return (
      <>
        <FilterTabs
          label="Status"
          options={[
            { value: 'all', label: 'All' },
            { value: 'customer', label: 'Customers' },
          ]}
          value={list.filter}
          onChange={list.setFilter}
        />
        <button type="button" onClick={() => list.setQ('pri')}>
          Search pri
        </button>
        <button type="button" onClick={() => list.setQ('')}>
          Clear search
        </button>
        <button
          type="button"
          onClick={() => {
            list.setQ('');
            list.toggleSort('status');
          }}
        >
          Clear search and sort by status
        </button>
        <output data-testid="search">{location.search}</output>
        <output data-testid="state">{`${list.q}|${list.filter}|${list.order}`}</output>
      </>
    );
  }

  it('keeps the filter and search in the address, leaving out the defaults', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/contacts']}>
        <Lists />
      </MemoryRouter>,
    );
    const group = screen.getByRole('group', { name: 'Status' });
    expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(group).getByRole('button', { name: 'Customers' }));
    expect(within(group).getByRole('button', { name: 'Customers' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('search')).toHaveTextContent('?filter=customer');
    await user.click(screen.getByRole('button', { name: 'Search pri' }));
    expect(screen.getByTestId('state')).toHaveTextContent('pri|customer|asc');
    await user.click(within(group).getByRole('button', { name: 'All' }));
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
    expect(screen.getByTestId('state')).toHaveTextContent('|all|asc');
  });

  it('keeps both of two changes made before the page draws again', async () => {
    // Leaving the search box for a column heading clears the search and sorts in one go.
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/contacts?q=tern']}>
        <Lists />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Clear search and sort by status' }));
    expect(screen.getByTestId('search')).toHaveTextContent(/^\?sort=status&order=asc$/);
  });

  it('reads the settings from the address', () => {
    render(
      <MemoryRouter initialEntries={['/contacts?q=ada&order=desc&filter=customer']}>
        <Lists />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('state')).toHaveTextContent('ada|customer|desc');
  });
});
