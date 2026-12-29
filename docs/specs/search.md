# Search

The search box in the top bar, which finds any organization, contact or deal. Part of [the spec](../spec.md), which has the index. The search box above each table is separate, and is in [records.md](records.md) (R7).

## Requirements

**R31. Search from any page.** A search box in the top bar finds organizations, contacts and deals by part of their name.

- Upper and lower case don't matter, including for accented letters: "élan" finds "Élan". Accents do matter: "elan" doesn't.
- Results are in three groups: Organizations, Contacts and Deals. A group with no match isn't shown.
- Each group shows up to five results. Names that start with the text come first, then the others, each in order of name. When a group has more, a line under it says "More match. Type more to narrow the list."
- Choosing a result opens its detail page, closes the results and empties the box.
- It works from the keyboard alone (R21).

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/search | Query: `q`. Three groups, `organizations`, `contacts` and `deals`. Each has up to five results and `more`, which is true when others match. An empty `q` finds nothing. |

Each result has the record's id and name. A contact or a deal also has its organization's name, to tell two of the same name apart.

## 4.7 Screens

**Search box**: at the left of the top bar, labelled "Search Accountable", with the placeholder "Search organizations, contacts and deals". The results open under it in a floating panel (4.8), over the page. Each result shows the name, and the organization in Ink 2 for a contact or a deal. The highlighted result uses the Strong fill.

- Nothing found: "No matches."
- The search fails: "Search didn't work. Try again."

## 4.9 Frontend: search

- The box is a combobox, and the results are its list box. The arrow keys move the highlight through every group, Enter opens the highlighted result, and Escape closes the results and keeps the text. A screen reader hears how many results there are.
- Nothing is highlighted until an arrow key or the mouse moves, so Enter doesn't open a result by surprise. The arrow keys go round at both ends. Focus stays in the box after a result opens.
- Leaving the box closes the results and keeps the text. Clicking the box or pressing an arrow key opens them again. After a failed search, Enter tries again.
- It asks the server 150 ms after the last key. Each answer is kept with the text it answers, so a slow answer never replaces a newer one. Until a new answer comes, the last results stay on screen. Opening a result or signing out drops any search still waiting.
- The text isn't part of the page's address, and doesn't change the search box above a table.

## 4.10 Backend: matching text

- `crm/search.py` runs one query for each kind of record. `%` and `_` in the text are matched as they are typed.
- Search gives the same matches on SQLite and Postgres. SQLite's own `lower()` changes only A to Z, so `db.py` gives each SQLite connection one that handles every letter. The search boxes above the tables use it too. It changes one letter at a time, as Postgres does, so part of a Greek word still matches the whole.

## 5. Design decisions

28\. **Search covers names only.** A name is what people remember, and results on it are easy to explain. The search box above each table also matches emails and organizations (R7).
