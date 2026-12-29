# Records: what they share

Tables, search and sort, forms, validation and deleting, for organizations, contacts and deals. Part of [the spec](../spec.md), which has the index.

## Requirements

### Tables

**R7. Every table has the same tools.** Organizations, Contacts and Deals each have:

- A search box. It matches the record's name. Contacts also match on email. Contacts and deals also match on the organization's name. Upper and lower case don't matter. The search in the top bar is separate (R31).
- Sortable column headings. Click a heading to sort by it; click again to reverse the order. The heading tells screen readers the current direction (`aria-sort`).
- An Add button above the table: Add organization, Add contact or Add deal.
- Edit and Delete on each row. Each button names its record, for example "Edit Northgate Logistics".
- A name in the table that links to the record's detail page.

Forms open in a dialog. The Organizations and Contacts tables sort by name by default.

### Deleting

**R8. Deleting asks first.** Delete always opens a confirmation dialog. The Cancel button has focus when the dialog opens. Nothing is deleted until the person chooses Delete. The dialog says what happens to linked records:

| Record | What happens to linked records |
|---|---|
| Organization | Its contacts and deals stay. They no longer link to an organization. |
| Contact | Its activities are deleted. Its deals stay and no longer link to a main contact. |
| Deal | Its activities and its stage changes are deleted. |
| Activity | Only the activity is deleted. |

The dialog gives the counts, for example "Its 4 contacts and 3 deals stay." The `delete-impact` endpoint supplies the counts (4.5). After a delete, focus goes to the start of the page's content. A delete from a record's own detail page goes back to the list. The records that stay count as last changed by the person who deleted (R27).

## 4.6 Validation

| Field | Rule |
|---|---|
| Names of organizations, contacts and deals | Required. From 1 to 200 characters after spaces are trimmed. |
| Website, industry, job title | Optional. Up to 200 characters. |
| Email | Optional. Up to 200 characters. Needs text, one @ and more text. |
| Phone | Optional. Up to 40 characters. |
| Notes | Optional. Up to 5,000 characters. |
| Activity description | Required. Up to 2,000 characters. |
| Value | Required. From $0 to $100,000,000, with at most two decimal places. |
| Probability | Whole number from 0 to 100. |
| Close date, follow-up date | A real calendar date. |
| Any text field, and the search text | No null character, a hidden one that a paste can bring in. Postgres can't store it. |
| Activity date and time | A real date and time ("Enter a real date and time."), not later than now. |
| Stage, status, activity type | One of the listed values only. |

The server makes the final check. The forms apply the same rules first, so the person sees the message before anything is sent. If the server rejects a field the form does not have, such as a contact deleted in the meantime, the form shows that error as its own message.

## 4.7 Screens

**Dialogs**: the add and edit forms, the activity form and the delete confirmation. Each opens over the page, traps focus and closes with Escape.

## 4.9 Frontend: tables, forms and deletes

- The search box keeps its own text and updates the address 150 ms after the last key. Without this, fast typing lost letters. When the box loses focus, it updates the address at once instead, so a search still waiting cannot land after a click has opened a record and send the page back to the list.
- Changes to a table's settings build on each other until the page draws again. Leaving the search box for a column heading clears the search and sorts in one go, and the address keeps both.
- After a delete, the deleted record's own detail and timeline queries are marked stale but not fetched (`refreshAfterDelete` in `api.ts`), so the way back to the list asks the server for nothing that has gone. A later visit to the address asks again and shows "not found".
- Contact and organization edits send only the fields that changed.
- Forms are plain controlled inputs. No form library is used.
- Links in table cells are plain links, opened by one handler on the table. This keeps the 1,000-contact table fast.

## 4.10 Backend: clean-up on delete

Clean-up on delete (R8), done in the same transaction as the delete:

- Organization: set `organization_id` to null on its contacts and deals. Then delete the organization.
- Contact: delete the activities with that `contact_id`. Set `contact_id` to null on its deals. Then delete the contact.
- Deal: delete the activities with that `deal_id` and the stage changes with that `deal_id`. Then delete the deal.

Each record that loses a link has its `updated_at` and `updated_by` set.

## 5. Design decisions

10\. **Search and sort happen on the server.** Lists return every match, which is at most 1,000 rows, so there is no paging.
