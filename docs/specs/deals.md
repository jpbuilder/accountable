# Deals

The deal record, late deals, probability, and what Won and Lost do. Part of [the spec](../spec.md), which has the index.

## Requirements

**R6. Deals.** Fields: name (required), organization (optional), main contact (optional), stage (required), value in US dollars (required), probability of close (0% to 100%, see R13) and close date (required). The table shows name, organization, main contact, stage, value, probability, expected revenue and close date. A filter above the table shows all deals or one stage. The default sort is by close date, soonest first. The detail page shows every field, the linked organization and main contact, the timeline (R11), a Log activity button, and who added the deal and who last changed it (R27).

A deal is **late** when its stage is open (New, Qualified, Proposal or Negotiation) and its close date is before today, in the team's time zone (R30). A late deal shows a Late marker with the number of days late. The marker appears in the table, on the detail page and on the pipeline card (R16).

### Probability and the Won stage

**R13. Probability of close.** Each stage has a usual probability:

| Stage | Usual probability |
|---|---|
| New | 10% |
| Qualified | 25% |
| Proposal | 50% |
| Negotiation | 75% |
| Won | 100% |
| Lost | 0% |

- A new deal takes the probability typed in the form. If none is typed, it takes its stage's usual probability.
- When the stage changes, the deal takes the new stage's usual probability. If the same save also sets a probability, the typed value is kept.
- A probability set by hand stays until the stage changes.
- Expected revenue for a deal is its value times its probability, rounded to the cent.

**R14. Won deals and close dates.**

- When a deal moves to Won, its main contact becomes a customer if the contact is a lead or qualified. A customer stays a customer. This applies to a drag and to the edit form.
- When a deal moves to Won or Lost, its close date becomes today, in the team's time zone (R30), unless the same save sets a close date.
- A deal added straight into Won or Lost follows the same rules: its close date is today unless the save sets one, and at Won its main contact becomes a customer. When a won deal gets a new main contact, that contact becomes a customer too.
- A deal counts as won in the month of its close date.

## 4.3 Data model

**deals**: id, name, organization_id (optional), contact_id (optional), stage (new, qualified, proposal, negotiation, won or lost), value_cents (zero or more), probability (whole number from 0 to 100), close_date, position (place in the stage's column, from 0), created_at, updated_at, created_by, updated_by

## 4.4 Rules

- `usual_probability(stage)`: the values in R13.
- `expected_revenue_cents(value_cents, probability)`: value times probability, rounded half up to the cent.
- `is_open(stage)`: true for New, Qualified, Proposal and Negotiation.
- `is_late(stage, close_date, today)`: true when the deal is open and the close date is before today. Days late is today minus the close date.
- `probability_after_stage_change(requested, new_stage)`: returns the requested probability if one is sent with the change, otherwise the usual probability for `new_stage`. (The stored probability is not an input: a stage change always replaces it.)

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/deals | List. Query: `q`, `stage` (all, or one stage), `sort` (name, organization, contact, stage, value, probability, expected_revenue or close_date), `order`. |
| POST, GET, PATCH, DELETE /api/deals/{id} | As for organizations. GET includes the organization and the main contact. PATCH applies R12 to R14. |
| GET /api/deals/{id}/delete-impact | Counts of the activities and stage changes that are deleted. |
| GET /api/deals/{id}/timeline | Timeline entries (R11). |

## 4.7 Screens

**Deals**: search, the stage filter, Add deal and the table. The detail page has the name as heading, a stage label, the Late marker if late, the fields with links to the organization and the main contact, the line that says who added it (R27) under them, the Timeline with a Log activity button, and Edit and Delete.

## 4.10 Backend: changing a deal's stage

`PATCH /api/deals/{id}` follows the same stage rules when the stage changes. A new position is placed at the bottom of the column.

## 5. Design decisions

1\. **Stage change by drag or by edit.** The stage's usual probability applies. A probability typed in the same save is kept (R13).

2\. **Close date on Won or Lost.** Set to today, unless the same save sets a date (R14).

4\. **Deals may have no organization and no main contact**, because deleting either one clears the link (R8).

15\. **Defaults.** A new contact is a lead. A new deal's close date is 30 days from today, or today if it is added at Won or Lost (R14). The deal form shows today for Won or Lost until a date is typed. A deal added from the Deals page starts at New.
