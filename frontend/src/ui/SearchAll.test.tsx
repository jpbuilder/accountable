import { act, fireEvent, screen, within } from '@testing-library/react';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchResults } from '../api';
import { App } from '../App';
import { signOut } from '../auth';
import { renderWithProviders } from '../test/render';
import { SearchAll } from './SearchAll';

const NONE = { results: [], more: false };
const NOTHING: SearchResults = { organizations: NONE, contacts: NONE, deals: NONE };
const HAR: SearchResults = {
  organizations: { results: [{ id: 1, name: 'Harbor Foods' }], more: false },
  contacts: {
    results: [
      { id: 2, name: 'Harriet Cole', organization_name: 'Harbor Foods' },
      { id: 3, name: 'Omar Hart', organization_name: null },
    ],
    more: true,
  },
  deals: { results: [{ id: 4, name: 'Harbor renewal', organization_name: null }], more: false },
};

function organizations(...names: string[]): SearchResults {
  const results = names.map((name, at) => ({ id: at + 1, name }));
  return { ...NOTHING, organizations: { results, more: false } };
}

/** Each search waits until the test answers it, so answers can come late and out of order. */
let searches: { q: string; answer: (body: unknown, status?: number) => Promise<void> }[];

beforeEach(() => {
  vi.useFakeTimers();
  searches = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://localhost');
      return new Promise<Response>((resolve) => {
        if (url.pathname !== '/api/search') return;
        const answer = async (body: unknown, status = 200) => {
          resolve(new Response(JSON.stringify(body), { status }));
          await tick();
        };
        searches.push({ q: url.searchParams.get('q')!, answer });
      });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

const box = () => screen.getByRole('combobox', { name: 'Search Accountable' });
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
const highlighted = () => screen.queryByRole('option', { selected: true })?.textContent ?? null;
const asked = () => searches.map(({ q }) => q);

function type(text: string) {
  fireEvent.change(box(), { target: { value: text } });
}

function press(key: string) {
  fireEvent.keyDown(box(), { key });
}

function Address() {
  return <output aria-label="Address">{useLocation().pathname + useLocation().search}</output>;
}

function show() {
  return renderWithProviders(
    <>
      <SearchAll />
      <Address />
    </>,
    { route: '/contacts?q=lee' },
  );
}

/** Type, wait for the search to be sent, and answer it. */
async function find(text: string, body: unknown, status?: number) {
  type(text);
  await tick(150);
  await searches.at(-1)!.answer(body, status);
}

describe('the results (R31)', () => {
  it('shows each group with a match, and says when more match', async () => {
    show();
    await find('har', HAR);
    const list = screen.getByRole('listbox', { name: 'Search results' });
    const groups = within(list).getAllByRole('group');
    expect(groups.map((group) => within(group).getAllByRole('option').length)).toEqual([1, 2, 1]);
    const contacts = within(list).getByRole('group', { name: 'Contacts' });
    expect(within(contacts).getByRole('option', { name: 'Harriet Cole Harbor Foods' })).toBe(
      within(contacts).getAllByRole('option')[0],
    );
    expect(
      within(contacts).getByText('More match. Type more to narrow the list.'),
    ).toBeInTheDocument();
    expect(within(groups[0]).queryByText(/More match/)).toBeNull();
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    expect(box()).toHaveAttribute('aria-controls', list.id);
  });

  it('leaves out a group with no match', async () => {
    show();
    await find('har', organizations('Harbor Foods'));
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Organizations' })).toBeInTheDocument();
  });

  it('tells a screen reader how many there are', async () => {
    show();
    const status = screen.getByRole('status', { name: '' });
    expect(status).toBeEmptyDOMElement();
    await find('har', HAR);
    expect(status).toHaveTextContent('4 results. More match. Type more to narrow the list.');
    await find('harb', organizations('Harbor Foods'));
    expect(status).toHaveTextContent(/^1 result\.$/);
  });

  it('says when nothing matches', async () => {
    show();
    await find('zzz', NOTHING);
    expect(screen.getByText('No matches.')).toBeInTheDocument();
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('says when the search fails, and Enter tries again', async () => {
    show();
    await find('har', { detail: 'Server error.' }, 500);
    expect(screen.getByText("Search didn't work. Try again.")).toBeInTheDocument();
    press('Enter');
    await tick();
    expect(asked()).toEqual(['har', 'har']);
    await searches[1].answer(HAR);
    expect(options()).toHaveLength(4);
    expect(screen.queryByText("Search didn't work. Try again.")).toBeNull();
  });
});

describe('when it asks (spec 4.9)', () => {
  it('asks once, 150 ms after the last key, without spaces around the text', async () => {
    show();
    type('h');
    await tick(100);
    type('ha');
    await tick(149);
    expect(asked()).toEqual([]);
    type('ha ');
    await tick(1);
    expect(asked()).toEqual(['ha']);
    expect(screen.getByLabelText('Address')).toHaveTextContent('/contacts?q=lee');
  });

  it('asks for nothing when there are only spaces', async () => {
    show();
    type('   ');
    await tick(1000);
    expect(asked()).toEqual([]);
  });

  it('a slow answer never replaces a newer one', async () => {
    show();
    type('har');
    await tick(150);
    type('harb');
    await tick(150);
    expect(asked()).toEqual(['har', 'harb']);
    await searches[1].answer(organizations('Harbor Foods'));
    expect(options()).toEqual(['Harbor Foods']);
    await searches[0].answer(organizations('Omar Hart Ltd', 'Harrow'));
    expect(options()).toEqual(['Harbor Foods']);
  });

  it('a slow failure never replaces a newer answer', async () => {
    show();
    type('har');
    await tick(150);
    await find('harb', organizations('Harbor Foods'));
    await searches[0].answer({}, 500);
    expect(options()).toEqual(['Harbor Foods']);
  });

  it('keeps the last results until the next ones come, but not after the box is emptied', async () => {
    show();
    await find('har', organizations('Harbor Foods'));
    type('hart');
    await tick(150);
    expect(options()).toEqual(['Harbor Foods']);
    type('');
    expect(options()).toEqual([]);
    type('z');
    await tick(150);
    expect(options()).toEqual([]);
    await searches[1].answer(organizations('Hart Ltd'));
    expect(options()).toEqual([]);
  });

  it('shows nothing from an answer that comes after Escape', async () => {
    show();
    type('har');
    await tick(150);
    press('Escape');
    await searches[0].answer(HAR);
    expect(options()).toEqual([]);
  });
});

describe('the keyboard (R21, R31)', () => {
  it('moves through every group and round at the ends', async () => {
    show();
    await find('har', HAR);
    expect(highlighted()).toBeNull();
    const seen = [];
    for (let at = 0; at < 5; at += 1) {
      press('ArrowDown');
      seen.push(highlighted());
      expect(box()).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('option', { selected: true }).id,
      );
    }
    expect(seen).toEqual([
      'Harbor Foods',
      'Harriet Cole Harbor Foods',
      'Omar Hart',
      'Harbor renewal',
      'Harbor Foods',
    ]);
    press('ArrowUp');
    expect(highlighted()).toBe('Harbor renewal');
  });

  it('Up from the box goes to the last result', async () => {
    show();
    await find('har', HAR);
    press('ArrowUp');
    expect(highlighted()).toBe('Harbor renewal');
  });

  it('Enter opens the highlighted result, closes the results and empties the box', async () => {
    show();
    await find('har', HAR);
    press('ArrowDown');
    press('ArrowDown');
    press('Enter');
    expect(screen.getByLabelText('Address')).toHaveTextContent('/contacts/2');
    expect(box()).toHaveValue('');
    expect(options()).toEqual([]);
  });

  it('Enter does nothing when no result is highlighted', async () => {
    show();
    await find('har', HAR);
    press('Enter');
    expect(screen.getByLabelText('Address')).toHaveTextContent('/contacts?q=lee');
    expect(options()).toHaveLength(4);
  });

  it('typing or new results take the highlight away', async () => {
    show();
    await find('har', HAR);
    press('ArrowDown');
    type('harb');
    expect(highlighted()).toBeNull();
    await tick(150);
    press('ArrowDown');
    expect(highlighted()).toBe('Harbor Foods');
    await searches[1].answer(organizations('Harbor View'));
    expect(highlighted()).toBeNull();
  });

  it('Escape closes the results and keeps the text, and Down opens them again', async () => {
    show();
    await find('har', HAR);
    press('Escape');
    expect(options()).toEqual([]);
    expect(box()).toHaveValue('har');
    press('ArrowDown');
    await tick();
    expect(options()).toHaveLength(4);
  });

  it('has no Tab stop in the results, not even the panel, which Chrome adds when it scrolls', async () => {
    show();
    await find('har', HAR);
    // jsdom has no layout, so it can't show the Tab key itself. layout.spec.ts does.
    const panel = screen.getByRole('listbox').parentElement!;
    expect(panel).toHaveClass('search-results');
    expect(panel).toHaveAttribute('tabindex', '-1');
    for (const option of screen.getAllByRole('option')) {
      expect(option).toHaveAttribute('tabindex', '-1');
    }
  });

  it('leaves the keys alone while an input method is composing', async () => {
    show();
    await find('har', HAR);
    press('ArrowDown');
    fireEvent.keyDown(box(), { key: 'Enter', isComposing: true });
    expect(box()).toHaveValue('har');
  });
});

describe('the mouse', () => {
  it('highlights the result under it and opens the one clicked', async () => {
    show();
    await find('har', HAR);
    const deal = screen.getByRole('option', { name: 'Harbor renewal' });
    fireEvent.mouseMove(deal);
    expect(highlighted()).toBe('Harbor renewal');
    // Not leaving the box is what keeps the results open long enough to be clicked.
    expect(fireEvent.mouseDown(deal)).toBe(false);
    fireEvent.click(deal);
    expect(screen.getByLabelText('Address')).toHaveTextContent('/deals/4');
    expect(box()).toHaveValue('');
  });

  it('closes on leaving the box, and opens again on clicking it', async () => {
    show();
    await find('har', HAR);
    fireEvent.blur(box());
    expect(options()).toEqual([]);
    fireEvent.click(box());
    await tick();
    expect(options()).toHaveLength(4);
  });
});

describe('a search still waiting (spec 4.9)', () => {
  it('is dropped when a result is opened', async () => {
    show();
    await find('har', HAR);
    // One search is not sent yet, and the results of the last one are still there to open.
    type('harb');
    press('ArrowDown');
    press('Enter');
    await tick(1000);
    expect(asked()).toEqual(['har']);
    expect(options()).toEqual([]);
  });

  it('is dropped when a result is opened before its answer comes', async () => {
    show();
    await find('har', HAR);
    type('harb');
    await tick(150);
    press('ArrowDown');
    press('Enter');
    await searches[1].answer(HAR);
    expect(options()).toEqual([]);
    expect(box()).toHaveValue('');
  });

  it('is dropped on signing out, sent or not', async () => {
    const { client } = renderWithProviders(<App />, { route: '/contacts' });
    type('har');
    await tick(150);
    type('harb');
    await act(() => signOut());
    await searches[0].answer(HAR);
    await tick(1000);
    expect(asked()).toEqual(['har']);
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText('Harbor Foods')).toBeNull();
    expect(client.getQueryCache().getAll()).toEqual([]);
  });
});
