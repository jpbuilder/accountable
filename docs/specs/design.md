# Look and feel

Navigation, the page frame, floating panels, fonts, colours, tone, formats and accessibility. Part of [the spec](../spec.md), which has the index.

## Requirements

**R2. Navigation.** The sidebar lists the five sections in this order: Dashboard, Organizations, Contacts, Deals, Pipeline. The current section is marked. A top bar on every page holds the search (R31) and the user menu (R29). Each page has one main heading. `/` opens the Dashboard. An unknown address shows a short "Page not found" message with a link to the Dashboard.

**R20. Brand and layout.** The app follows the brand skill for fonts, colours, surfaces and tone. Where brand guidance and general design advice differ, the brand wins. Light mode is the default, and dark mode and System are choices (R25). The layout works at 1280 px wide and wider. The Dashboard is visually strong: the figures, the two charts, the pipeline visual and the funnel.

**R21. Keyboard and labels.** Every action works from the keyboard. That covers signing in and out, searching from the top bar, choosing a theme, sorting, searching, filtering, adding, editing, deleting, logging an activity, marking a follow-up done and moving a card (R15).

- Every control has a label that a screen reader reads. An icon-only button names its record.
- Focus is visible on every control.
- Dialogs trap focus, close with Escape and return focus to the control that opened them.
- Form errors appear next to the field and are announced.
- Colour is never the only signal. Each stage has a name. A late deal has the word Late. A status has a word.

**R24. Formats.** Amounts show a dollar sign and thousands separators, for example $12,500. Column headings and chart titles that show amounts also say USD. Dates show as 23 Nov 2026. Times, and the dates in "Added by" and "Last changed by" (R27), show in the time zone of the person's own computer, while "today" follows the team's (R30).

## 4.7 Screens

Every page has the same frame. A sidebar panel holds the Accountable wordmark (Instrument Serif) and the five links. The main area sits on the page background. The top bar runs across the main area, on the page background too: the search box at the left (R31) and the user menu's button at the right (R29). Under it, each page has its heading, then its tools (search, filter, Add button), then its content. A page opens at its top. Back and Forward return to the place that was left. An email address too long for its space breaks after the @.

**Not found**: an address that matches no page shows "Page not found" with a link to the Dashboard (R2). A record that does not exist shows a heading such as "Deal not found", the line "It may have been deleted." and a link back to its list. An address that cannot name a record, such as `/deals/abc`, shows the same without asking the server.

## 4.8 Visual design

**Fonts**

- Instrument Sans for headings, body text and labels.
- Instrument Serif for the wordmark and the one accent line on the Dashboard. Not for body text.
- JetBrains Mono for amounts, percentages, counts, dates and identifiers in tables and tiles.

**Colours (light mode)**

These are tokens on `:root`, in `frontend/src/styles/tokens.css`. Dark mode gives the same tokens other values ([dark-mode.md](dark-mode.md)). The brand skill gives the first set. The darker variants are added here so that small text passes contrast checks. The ratios are WCAG contrast ratios.

| Token | Hex | Used for | Text on it |
|---|---|---|---|
| Page | `#F0F4F5` | Page background | Midnight |
| Panel | `#FFFFFF` | Panels, cards, tables, dialogs | Midnight |
| Midnight | `#073B4C` | Text and headings. Won stage. | White, 12:1 |
| Sea Green | `#06D6A0` | New stage, primary buttons, Customer status, chart line | Midnight, 6.4:1 |
| Marigold | `#FFC145` | Qualified stage, Qualified status | Midnight, 7.5:1 |
| Coral | `#F78C6B` | Proposal stage, Lead status | Midnight, 5.1:1 |
| Cerulean | `#118AB2` | Negotiation chart fills and bars. No text on it. | Not for text |
| Cerulean dark | `#0E7090` | Negotiation stage label and buttons | White, 5.6:1 |
| Raspberry | `#EF476F` | Late dot and alert shapes. No text on it. | Not for text |
| Raspberry dark | `#B3173F` | Delete button fill. The Late text token has the same value in light mode. | White, 6.7:1 |
| Sea Mist | `#CDD8DB` | Lost stage, secondary buttons | Midnight, 8.3:1 |

Ink variants for text on white panels, where the brand's Sea Green, Marigold or Coral would otherwise be used for text:

- Sea Green ink `#05805F`, 4.9:1 on white
- Marigold ink `#8A5D00`, 5.8:1 on white
- Coral ink `#A34A24`, 5.9:1 on white

Rules that follow from these values:

- Cerulean and Raspberry with white text reach about 4:1. They are not used for small text. Use the dark variants instead.
- Stage colours are the same wherever a stage appears: New Sea Green, Qualified Marigold, Proposal Coral, Negotiation Cerulean, Won Midnight, Lost Sea Mist. A stage label that is text uses the dark variant where needed, so Negotiation labels use Cerulean dark.
- Sea Green, Marigold and Coral lead the multi-series sets, as the brand asks. Raspberry is not a stage colour. It means late or alert.

**Surfaces**

- Panels are rounded, about 14 px: white in light mode and black in dark mode, as the brand skill gives. They have no outline, no border and no shadow. A floating panel is the one exception.
- A floating panel opens over the page: the user menu and the search results. In light mode it is white with a soft Midnight shadow, as a white panel over white panels would have no visible edge. In dark mode it is Mist tint with no shadow. Both are tokens. In dark mode, Ink on it is 9.2:1, Ink 2 is 5.2:1 and the focus ring is 3.4:1.
- Table rows are separated by space. A row shows the Mist tint on hover. There are no dividing lines at the top of the page or on one edge of a panel.
- The focus ring is a 3 px Cerulean ring outside the control.
- No gradients. Charts use flat fills.

**Tone**

Plain business English. Short labels, such as "Add deal", "Save", "Cancel", "Delete", "Log activity", "Mark done", "Sign in" and "Sign out". No exclamation marks. Empty states state the fact, for example "No deals in this stage."

**Money and dates**

Amounts show the dollar sign, for example $12,500. Percentages show as 50%. Dates show as 23 Nov 2026. These follow R24.

## 5. Design decisions

8\. **Stage colours.** The funnel and the pipeline use Sea Green, Marigold, Coral and Cerulean in that order. Won is Midnight (a lighter Midnight in dark mode, decision 22) and Lost is Sea Mist. That keeps Raspberry for late and alert signals. The brand skill puts Raspberry fifth in a set of five, but a Raspberry Won bar would read as an alert.

16\. **Accessibility.** Beyond keyboard use and labels, Accountable has visible focus, announced errors and automated axe checks (R21).

17\. **Money shows the dollar sign on every amount.** Headings and chart titles that show amounts also say USD (R24).

18\. **Darker text variants.** The colour table in 4.8 adds darker variants of Cerulean and Raspberry, and ink variants of Sea Green, Marigold and Coral, so small text passes contrast checks.

32\. **A soft shadow on floating panels.** The brand rules out outlines on panels, and the user menu and search results open over panels of the same white. A shadow shows their edge without a line. Nothing else has one.
