# Spec: Accountable

This file and the area files in `docs/specs/` describe Accountable as it is today: the problem it solves, what it does and how it is built. Together they are the authority on the product. This file is the summary and the index; the detail is in the area files. A change updates the files it affects on its own branch, so that once the change is merged, they describe the product with that change in it.

Each change also has a folder, `docs/changes/<branch name>/`, with its `intent.md` and `plan.md`. Those are the record of that change. Where they differ from the spec, the spec is right.

The stack is in [TECH_STACK.md](TECH_STACK.md), and the look follows the brand skill in `.claude/skills/brand/SKILL.md`.

How to use it: read this file, then only the area files your work touches.

## Area files

| File | What it covers | Requirements | Decisions |
|---|---|---|---|
| [running.md](specs/running.md) | Starting the app, on this computer and on the web, the settings, the sample data, saving, reset, the team's time zone, speed and platform | R1, R3, R18, R19, R22, R23, R30, R32 | 11 to 13, 29, 30 |
| [sign-in.md](specs/sign-in.md) | Signing in and out, the user menu, people's names, and who added and last changed each record | R26 to R29 | 25 to 27 |
| [search.md](specs/search.md) | The search box in the top bar | R31 | 28 |
| [records.md](specs/records.md) | Tables, search and sort, forms, validation and deleting, for organizations, contacts and deals | R7, R8 | 10 |
| [organizations.md](specs/organizations.md) | The organization record, its table and its page | R4 |  |
| [contacts.md](specs/contacts.md) | The contact record, its statuses, its table and its page | R5 | 5 |
| [deals.md](specs/deals.md) | The deal record, late deals, probability, and what Won and Lost do | R6, R13, R14 | 1, 2, 4, 15 |
| [pipeline.md](specs/pipeline.md) | The board, moving cards, and the totals | R15, R16 |  |
| [activities.md](specs/activities.md) | Logging activities, follow-ups, timelines and stage change entries | R9 to R12 | 3, 6 |
| [dashboard.md](specs/dashboard.md) | The figures, the charts, the pipeline visual and the funnel | R17 | 7, 9, 19 |
| [design.md](specs/design.md) | Navigation, the page frame, floating panels, fonts, colours, tone, formats and accessibility | R2, R20, R21, R24 | 8, 16 to 18, 32 |
| [dark-mode.md](specs/dark-mode.md) | The theme choice, the dark colours and how the choice is kept | R25 | 22 to 24 |
| [architecture.md](specs/architecture.md) | The stack, the repository layout, and how the frontend, the API and the database are built |  | 14, 20, 31 |
| [testing.md](specs/testing.md) | The commands, the hooks, the tests, the acceptance criteria and the manual check |  | 21, 33 |

Requirement, section and decision numbers are referred to in the code, such as "R8" or "spec 4.7". Keep them stable: add new ones at the end of their list. The table above finds a requirement or a decision, and section 4 below finds a section. A new area file gets a row in both.

## Problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## 1. What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM that a small team shares on the web: a private Salesforce that does the everyday CRM essentials really well. It should feel sharp, modern and professional, and be a pleasure to use.

It has five sections (Dashboard, Organizations, Contacts, Deals and Pipeline), four kinds of record (organization, contact, deal and activity), sample data and a dashboard. Everyone signs in and works on the same records, each record shows who added it, and a search box on every page finds any organization, contact or deal. It is used in Google Chrome and needs an internet connection. The team's app runs on Render, with its data and sign-in on Supabase. It also runs on one computer with local data, for development and for trying it out. Anything under "Not in Accountable yet" in section 3 is out of scope.

## 2. Who uses it

A small sales team, every working day, on laptop or desktop screens at least 1280 px wide. One of them, the owner, adds people in Supabase and looks after the app on Render. The person who starts the app on their own computer may not be a developer. No other systems are involved yet.

## 3. Requirements

What Accountable does, as numbered requirements (R1 to R32). Each is in one area file, listed above.

### Not in Accountable yet

- Roles and permissions: everyone can do everything
- Signing in with Google, magic links or a password reset
- Adding people, or changing a name, inside the app
- A full history of who changed what. Each record keeps who added it and who last changed it.
- Moving the data in a local SQLite file to the team's database
- Working without an internet connection
- A layout for phones
- AI features
- Email, calendar or phone integrations
- Currencies other than US dollars
- Reports beyond the Dashboard
- Tags or custom fields
- Changing the pipeline stages
- Importing or exporting data

## 4. Design

A section that covers several areas is split between their files, under the same number.

| Section | Where |
|---|---|
| 4.1 Stack and repository layout | [architecture.md](specs/architecture.md) |
| 4.2 Architecture | [architecture.md](specs/architecture.md) |
| 4.3 Data model | [architecture.md](specs/architecture.md), [running.md](specs/running.md), [sign-in.md](specs/sign-in.md), [organizations.md](specs/organizations.md), [contacts.md](specs/contacts.md), [deals.md](specs/deals.md), [activities.md](specs/activities.md) |
| 4.4 Rules | [architecture.md](specs/architecture.md), [sign-in.md](specs/sign-in.md), [deals.md](specs/deals.md), [activities.md](specs/activities.md), [dashboard.md](specs/dashboard.md) |
| 4.5 API | [architecture.md](specs/architecture.md), [sign-in.md](specs/sign-in.md), [search.md](specs/search.md), [organizations.md](specs/organizations.md), [contacts.md](specs/contacts.md), [deals.md](specs/deals.md), [pipeline.md](specs/pipeline.md), [activities.md](specs/activities.md), [dashboard.md](specs/dashboard.md) |
| 4.6 Validation | [records.md](specs/records.md) |
| 4.7 Screens | [sign-in.md](specs/sign-in.md), [search.md](specs/search.md), [records.md](specs/records.md), [organizations.md](specs/organizations.md), [contacts.md](specs/contacts.md), [deals.md](specs/deals.md), [pipeline.md](specs/pipeline.md), [dashboard.md](specs/dashboard.md), [design.md](specs/design.md) |
| 4.8 Visual design | [sign-in.md](specs/sign-in.md), [dashboard.md](specs/dashboard.md), [design.md](specs/design.md), [dark-mode.md](specs/dark-mode.md) |
| 4.9 Frontend structure | [architecture.md](specs/architecture.md), [sign-in.md](specs/sign-in.md), [search.md](specs/search.md), [records.md](specs/records.md), [pipeline.md](specs/pipeline.md), [dark-mode.md](specs/dark-mode.md) |
| 4.10 Backend structure | [architecture.md](specs/architecture.md), [running.md](specs/running.md), [sign-in.md](specs/sign-in.md), [search.md](specs/search.md), [records.md](specs/records.md), [deals.md](specs/deals.md), [pipeline.md](specs/pipeline.md) |
| 4.11 Sample data | [running.md](specs/running.md) |
| 4.12 Commands and hooks | [testing.md](specs/testing.md) |
| 4.13 Testing | [testing.md](specs/testing.md) |
| 4.14 Settings | [running.md](specs/running.md) |
| 4.15 The team's app on Render | [running.md](specs/running.md) |

## 5. Design decisions

The choices behind the design, with the reason for each, are numbered 1 to 33. Each is in one area file, listed above. A change that reverses one updates it there.

## 6. Acceptance criteria

The 14 criteria, with the requirements and tests that cover each one, are in [testing.md](specs/testing.md).

## 7. Manual check (criterion 8)

The checklist is in [testing.md](specs/testing.md).
