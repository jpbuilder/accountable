# Organizations

The organization record, its table and its page. Part of [the spec](../spec.md), which has the index.

## Requirements

**R4. Organizations.** Fields: name (required), website, industry and notes. The table shows name, industry, website, number of contacts and number of deals. The detail page shows every field, the organization's contacts and its deals. Each contact and deal links to its own page. The page also shows who added the organization and who last changed it (R27).

## 4.3 Data model

**organizations**: id, name, website, industry, notes, created_at, updated_at, created_by, updated_by

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/organizations | List. Query: `q`, `sort` (name, industry, website, contacts or deals), `order` (asc or desc). |
| POST /api/organizations | Create. |
| GET /api/organizations/{id} | One organization, with its contacts and deals. |
| PATCH /api/organizations/{id} | Change some fields. |
| DELETE /api/organizations/{id} | Delete, and clear the links (R8). |
| GET /api/organizations/{id}/delete-impact | Counts of the contacts and deals that stay. |

## 4.7 Screens

**Organizations**: search, Add organization and the table (R7). The detail page has the name as heading, the fields, Edit and Delete, the line that says who added it (R27) under the fields, and two lists: Contacts and Deals. Each row links to its page.
