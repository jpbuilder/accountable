# Contacts

The contact record, its statuses, its table and its page. Part of [the spec](../spec.md), which has the index.

## Requirements

**R5. Contacts.** Fields: name (required), email, phone, job title, organization and status (lead, qualified or customer). A lead is a contact with the lead status, so there is no separate list of leads. A new contact starts as a lead. The table shows name, organization, job title, email, phone and status. A filter above the table shows All, Lead, Qualified or Customer. The detail page shows every field, the linked organization, the contact's deals, the timeline (R11), and who added the contact and who last changed it (R27).

## 4.3 Data model

**contacts**: id, name, email, phone, job_title, organization_id (optional link to organizations), status (lead, qualified or customer), created_at, updated_at, created_by, updated_by

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/contacts | List. Query: `q`, `status` (all, lead, qualified or customer), `sort`, `order`. |
| POST, GET, PATCH, DELETE /api/contacts/{id} | As for organizations. GET includes the organization and the deals. |
| GET /api/contacts/{id}/delete-impact | Counts of the activities that are deleted and the deals that stay. |
| GET /api/contacts/{id}/timeline | Timeline entries (R11). |

## 4.7 Screens

**Contacts**: search, the status filter, Add contact and the table. The detail page has the name as heading, Edit and Delete, the fields with a link to the organization, the line that says who added it (R27) under them, the Deals list, and the Timeline with a Log activity button above it.

## 5. Design decisions

5\. **A single name field for contacts.**
