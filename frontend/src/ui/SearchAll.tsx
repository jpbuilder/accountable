// The top bar's search (R31, spec 4.9): finds any organization, contact or deal by its name. The
// box is a combobox and the results are its list box. Focus stays in the box, and the arrow keys
// move the highlight. The search box above a table is separate, in Table.tsx.

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api, keys, type SearchResult, type SearchResults } from '../api';
import { plural } from '../format';

const WAIT_MS = 150;
const MORE = 'More match. Type more to narrow the list.';

const GROUPS = [
  { kind: 'organizations', label: 'Organizations' },
  { kind: 'contacts', label: 'Contacts' },
  { kind: 'deals', label: 'Deals' },
] as const;

interface Option extends SearchResult {
  path: string;
  /** Its place among all the results, which the highlight and the arrow keys go by. */
  at: number;
}

interface Group {
  kind: (typeof GROUPS)[number]['kind'];
  label: string;
  more: boolean;
  options: Option[];
}

/** The groups that have results, in the order they show, with the results numbered in that order. */
function listGroups(answer: SearchResults | undefined): Group[] {
  if (!answer) return [];
  let at = 0;
  return GROUPS.map(({ kind, label }) => ({
    kind,
    label,
    more: answer[kind].more,
    options: answer[kind].results.map((result) => ({
      ...result,
      path: `/${kind}/${result.id}`,
      at: at++,
    })),
  })).filter((group) => group.options.length > 0);
}

/** What a screen reader hears. With no results to list, it is also the message on screen. */
function statusText(answer: SearchResults | undefined, groups: Group[], failed: boolean): string {
  if (failed) return "Search didn't work. Try again.";
  if (!answer) return '';
  const count = groups.flatMap((group) => group.options).length;
  if (count === 0) return 'No matches.';
  const more = groups.some((group) => group.more);
  return `${plural(count, 'result')}.${more ? ` ${MORE}` : ''}`;
}

/** One step down or up through the options, going round at either end. Null when there are none. */
function nextIndex(current: number | null, step: 1 | -1, count: number): number | null {
  if (count === 0) return null;
  if (current === null) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

export function SearchAll() {
  const id = useId();
  const listId = `${id}-list`;
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  // `round` goes up each time the box is emptied, so a new search never shows an old one's results.
  const [asked, setAsked] = useState({ round: 0, text: '' });
  const [highlight, setHighlight] = useState<{ answer: SearchResults; index: number } | null>(null);
  const highlighted = useRef<HTMLButtonElement>(null);

  const typed = text.trim();
  useEffect(() => {
    if (!typed) return;
    const timer = setTimeout(() => setAsked(({ round }) => ({ round, text: typed })), WAIT_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  // The text is part of the key, so each answer stays with the text it answers. Until a new answer
  // comes, the last one in this round stays on screen.
  const query = useQuery({
    queryKey: keys.search(asked.round, asked.text),
    queryFn: () => api.search(asked.text),
    enabled: open && asked.text !== '',
    placeholderData: (last, lastQuery) =>
      lastQuery?.queryKey[1] === asked.round ? last : undefined,
    // Someone is waiting for this one, so say at once that it failed.
    retry: false,
  });

  const answer = open && asked.text && !query.isError ? query.data : undefined;
  const failed = open && asked.text !== '' && query.isError;
  const groups = listGroups(answer);
  const options = groups.flatMap((group) => group.options);
  // A highlight belongs to the results it was made on, and goes when they change.
  const index = highlight && highlight.answer === answer ? highlight.index : null;
  const status = statusText(answer, groups, failed);

  useEffect(() => {
    if (index !== null) highlighted.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  function empty() {
    setAsked(({ round }) => ({ round: round + 1, text: '' }));
    setHighlight(null);
    setOpen(false);
  }

  function change(next: string) {
    setText(next);
    setHighlight(null);
    if (next.trim()) setOpen(true);
    else empty();
  }

  function choose(option: Option) {
    setText('');
    empty();
    navigate(option.path);
  }

  function move(step: 1 | -1) {
    setOpen(true);
    const next = nextIndex(index, step, options.length);
    if (answer && next !== null) setHighlight({ answer, index: next });
  }

  function onKeyDown(event: KeyboardEvent) {
    // These keys belong to the input method while it is composing a letter.
    if (event.nativeEvent.isComposing || !typed) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (index !== null) choose(options[index]);
      else if (failed) void query.refetch();
    } else if (event.key === 'Escape') {
      setHighlight(null);
      setOpen(false);
    }
  }

  return (
    <div className="search search-all">
      <label className="visually-hidden" htmlFor={id}>
        Search Accountable
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        placeholder="Search organizations, contacts and deals"
        autoComplete="off"
        maxLength={200}
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={options.length > 0 ? listId : undefined}
        aria-activedescendant={index === null ? undefined : `${id}-${index}`}
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={onKeyDown}
        onClick={() => setOpen(typed !== '')}
        onBlur={() => setOpen(false)}
      />
      {/* Focus stays in the box, as leaving the box closes the results. Pressing the mouse here doesn't
          move it, and tabIndex keeps Tab from stopping here, as Chrome does on a panel that scrolls. */}
      <div
        className={status ? 'floating search-results' : undefined}
        role="presentation"
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
      >
        {answer && options.length > 0 && (
          <div id={listId} role="listbox" aria-label="Search results">
            {groups.map(({ kind, label, more, options: results }) => (
              <div key={kind} role="group" aria-labelledby={`${id}-${kind}`}>
                <div className="result-group" id={`${id}-${kind}`} role="presentation">
                  {label}
                </div>
                {results.map((option) => (
                  <button
                    key={option.path}
                    ref={option.at === index ? highlighted : undefined}
                    id={`${id}-${option.at}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={option.at === index}
                    className="result"
                    onMouseMove={() =>
                      option.at !== index && setHighlight({ answer, index: option.at })
                    }
                    onClick={() => choose(option)}
                  >
                    <span className="t">{option.name}</span>
                    {option.organization_name && (
                      <>
                        {' '}
                        <span className="o">{option.organization_name}</span>
                      </>
                    )}
                  </button>
                ))}
                {more && (
                  <div className="result-more" role="presentation">
                    {MORE}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {/* Always on the page, so a screen reader hears each change to its text. */}
        <p role="status" className={options.length > 0 ? 'visually-hidden' : 'result-status'}>
          {status}
        </p>
      </div>
    </div>
  );
}
