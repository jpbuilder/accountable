# Dashboard

The figures, the charts, the pipeline visual and the funnel. Part of [the spec](../spec.md), which has the index.

## Requirements

**R17. Dashboard.** The Dashboard shows:

- Four figures in one panel: revenue won in the last 12 months, deals won in the last 12 months, open pipeline (value and count of open deals), and expected revenue from open deals.
- A line chart of revenue won for each of the last 12 months, including the current month. A month with no wins shows zero.
- A bar chart of deals won for each of the same 12 months.
- A pipeline visual: the value of open deals by stage (New to Negotiation) as one stacked bar, with the value and count for each stage.
- A sales funnel. Each stage counts the deals now at that stage or further on. New counts all deals at New, Qualified, Proposal, Negotiation or Won. Qualified counts all deals at Qualified or further on. The rest follow the same pattern, and Won counts the deals at Won. Lost deals are not counted. A note under the funnel says so.
- The follow-ups panel (R10).
- The recent activity list (R11).

The backend works out every figure from the data, so the figures always match the records. They cover the whole team's records. The months are calendar months in the team's time zone (R30).

## 4.4 Rules

- `last_twelve_months(today)`: the 12 calendar months, oldest first, ending with the current month (R17).
- `funnel_counts(stage_counts)`: the cumulative counts in R17.

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/dashboard | Every dashboard figure (R17), in one response. |

## 4.7 Screens

**Dashboard**

- Heading "Dashboard", with the accent line "How sales are going" in Instrument Serif.
- Row 1: one panel with four figures side by side. Each has a small colour dot, a label, a large figure in JetBrains Mono and a line of context, such as "Last 12 months" or "22 open deals". The large figures shrink from 40 px on narrower screens, so seven-figure amounts fit at 1280 px.
- Row 2: the revenue line chart, full width.
- Row 3: the pipeline visual, full width. One stacked bar in stage order, with a tile under it for each stage that gives its name, value and count.
- Row 4: the deals-won bar chart (7 of 12 columns) and the funnel (5 of 12).
- Row 5: the follow-ups panel and the recent activity list, half width each.

## 4.8 Visual design

**Charts**

- Revenue line: Sea Green line, 3 px, with a point for each month.
- Deals-won bars: Cerulean.
- Pipeline visual: one stacked bar in stage order (Sea Green, Marigold, Coral, Cerulean), with a tile under it for each stage that gives its name, value and count.
- Funnel: five horizontal bars, New to Won, centred on one axis, in the stage colours. Counts sit at the right in JetBrains Mono.
- Gridlines in the Gridline token. Axis labels in Ink, JetBrains Mono, 12 px. The tooltip uses the Strong fill.
- The line and bar charts each have a hidden table of their figures for screen readers. The pipeline visual and the funnel show their figures as text.
- Chart colours come from the tokens, in both modes. Recharts sets colours as SVG attributes, which cannot read CSS variables, so the Dashboard reads the token values from the page's computed style and draws the charts again when the mode changes. The stacked bar and the funnel are HTML blocks and use the tokens in CSS.

## 5. Design decisions

7\. **Lost deals are left out of the funnel.** Lost is an end state, not a stage further on.

9\. **Chart types.** Line for revenue won per month. Bar for deals won per month. Stacked bar for open value by stage. Funnel for the cumulative counts.

19\. **Dashboard and pipeline design.** Mockup option D (`docs/mockups/option-d.html`) was chosen from the four mockups in `docs/mockups/`. Its layout is used in 4.7 and 4.8. Options A to C stay in the repo for reference.
