# Activities, follow-ups and timelines

Logging activities, follow-ups, timelines and stage change entries. Part of [the spec](../spec.md), which has the index.

## Requirements

### Activities and follow-ups

**R9. Activities.** From any contact page or deal page, the person can log an activity. An activity has:

- a type: note, call or email
- a description (required)
- when it happened: a date and time, set to now by default, and never later than now
- a follow-up date (optional)
- a done checkbox, shown once a follow-up date is set

An activity can be edited and deleted. It belongs to one contact or to one deal, never to both. Anyone on the team can edit or delete any activity.

**R10. Follow-ups on the Dashboard.** A follow-up is an activity that has a follow-up date and is not done. The Dashboard lists:

- overdue follow-ups: the date is before today
- follow-ups coming up: the date is from today to seven days from today, inclusive

Today is the day in the team's time zone (R30). The list shows the whole team's follow-ups.

Each follow-up has a Mark done checkbox. Marking it done removes it from the Dashboard at once. The activity stays in the timeline. Follow-ups due more than seven days ahead are not on the Dashboard. If marking done does not save, the box unticks and a message says so. The Done checkbox in a timeline also says so when the save fails.

### Timelines and stage changes

**R11. Timelines.** A timeline is a list of entries, newest first. Each entry shows its date and time, a short label and the record it relates to. An activity in a contact's or deal's timeline also shows who added it, and who last changed it once it has been changed (R27).

- The contact timeline shows the contact's activities and the stage changes on the contact's deals.
- The deal timeline shows the deal's activities and its stage changes.
- The Dashboard's recent activity shows the 10 newest activities and stage changes across all records.

**R12. Stage changes are recorded by the app.** Whenever a deal's stage changes, by drag or by the edit form, the app adds an entry such as "Moved from Proposal to Negotiation". The person does nothing extra. The entry doesn't say who moved the deal.

- No entry is made when a deal is created, or when a card moves to another place in the same column.
- Stage change entries cannot be edited. They are removed when their deal is deleted.

## 4.3 Data model

**activities**: id, type (note, call or email), contact_id (optional), deal_id (optional), description, occurred_at, follow_up_date (optional), is_done, created_at, updated_at, created_by, updated_by. Exactly one of contact_id and deal_id is set. A CHECK constraint enforces this.

**stage_changes**: id, deal_id, from_stage, to_stage, changed_at

## 4.4 Rules

- `follow_up_bucket(due, today)`: returns overdue, coming_up or later (R10).
- `timeline_order(entries, key)`: newest first. Ties are broken by kind (activities before stage changes), then by id. `key` reads the time, kind and id from an entry, so contact and deal timelines can share it.

## 4.5 API

| Method and path | Purpose |
|---|---|
| POST /api/activities | Log an activity. The body names either a contact or a deal. |
| PATCH /api/activities/{id} | Edit an activity, or mark it done. |
| DELETE /api/activities/{id} | Delete an activity. |

## 5. Design decisions

3\. **Activities belong to one record.** An activity sits on a contact or on a deal. The contact timeline shows the contact's own activities and the stage changes on its deals. An activity logged on a deal does not appear on the contact's timeline.

6\. **"Coming up" means today through seven days from today**, inclusive (R10).
