# Dark mode

The switch, the dark colours and how the choice is kept. Part of [the spec](../spec.md), which has the index.

## Requirements

**R25. Dark mode.** A switch labelled "Dark mode" sits at the foot of the sidebar, so it is on every page. It turns dark mode on and off at once, with no reload.

- Light mode is the default. Light mode looks exactly as it did before dark mode was added, apart from the switch.
- The choice is kept in this browser and survives a reload and a restart of the app. Another browser, or a browser whose saved choice is cleared, starts in light mode.
- Dark mode covers every section, every page and every part of a page: the sidebar, tables, pills, the pipeline board, the charts, dialogs, forms and messages.
- Text in dark mode meets the same contrast rules as light mode (4.8). Focus stays visible.
- The page opens in the saved mode straight away, with no flash of the other mode.

## 4.8 Visual design

**Colours (dark mode)**

Dark mode sets `data-theme="dark"` on the `<html>` element. A second block in `tokens.css`, `:root[data-theme='dark']`, gives the tokens below their dark values. Light mode has no attribute, so `:root` alone applies. Every colour in the app, including hover shades, the dialog backdrop and the chart colours, is a token in `tokens.css`. No other file holds a colour value or checks the mode to pick one.

The brand gives the page and panel colours and Sea Mist as the ink. The other dark values are added here so that text passes the same contrast checks as light mode: at least 4.5:1 for text, and at least 3:1 for chart shapes and the focus ring against what they sit on. Ratios are against black panels unless stated.

| Token | Light | Dark | Used for in dark mode | Contrast in dark mode |
|---|---|---|---|---|
| Page | `#F0F4F5` | `#04232E` | Page background, pipeline lanes | Ink 11.2:1 |
| Panel | `#FFFFFF` | `#000000` | Panels, cards, tables, dialogs, the sidebar | Ink 14.4:1 |
| Ink | `#073B4C` | `#CDD8DB` | Text and headings | 14.4:1, 11.2:1 on Page |
| Ink 2 | `#3D5E68` | `#8FA6AD` | Secondary text | 8.2:1, 6.4:1 on Page |
| Sea Green ink | `#05805F` | `#06D6A0` | Sea Green text | 11.1:1 |
| Marigold ink | `#8A5D00` | `#FFC145` | Marigold text | 13.0:1 |
| Coral ink | `#A34A24` | `#F78C6B` | Coral text | 8.9:1 |
| Cerulean ink | `#0E7090` | `#5BC0E3` | Checkboxes and radio buttons. In light mode it is Cerulean dark | 10.1:1 |
| Late text | `#B3173F` | `#FF8FA8` | Late label text, field and form errors, failure messages, the invalid-field ring | 7.6:1 on Late tint |
| Late tint | `#FBE3EA` | `#3D0F1C` | Late label background | |
| Mist tint | `#E6EEF0` | `#12333E` | Row hover, filter tab hover, quiet fills | Ink 9.2:1, Ink 2 5.2:1 |
| Strong fill | `#073B4C` | `#CDD8DB` | Current sidebar link, chosen filter tab, skip link, chart tooltip | Its text, 12:1 light (white), 8.3:1 dark (Midnight) |
| Won | `#073B4C` | `#2C7D96` | Won stage: pill, bar, funnel | White text 4.7:1. 4.5:1 against Panel, 3.5:1 against Page |
| Gridline | `#CDD8DB` | `#24444F` | Chart gridlines | Decorative |
| Backdrop | `rgba(7, 59, 76, 0.45)` | `rgba(0, 0, 0, 0.7)` | Behind an open dialog | |

These stay the same in both modes, with the same text on them:

- Sea Green, Marigold, Coral and Sea Mist fills, with Midnight text (6.4:1, 7.5:1, 5.1:1 and 8.3:1). The primary button stays Sea Green with Midnight text; the secondary button stays Sea Mist with Midnight text.
- Cerulean as chart fills and the focus ring: 5.3:1 against Panel, 4.1:1 against Page.
- Cerulean dark and Raspberry dark fills with white text (5.6:1 and 6.8:1): the Negotiation label and the Delete button.
- Raspberry for the Late dot and alert shapes: 5.8:1 against Panel.
- The hover shades of the primary, secondary and Delete buttons (`#05C793`, `#BFCDD1`, `#9C1336`), now tokens.

Rules that follow:

- In light mode the ink variants are darker than the brand colours. In dark mode the brand's Sea Green, Marigold and Coral are already light enough for text on black, so the ink variants take the brand values, as the brand skill asks ("lighten them on dark ones"). Cerulean and Raspberry text use the lighter values above.
- Midnight cannot be the Won colour on a dark page, as it would barely show. Dark mode uses a lighter Midnight, `#2C7D96`, for Won, still with white text (decision 22).
- The Strong fill swaps: Midnight with white text in light mode, Sea Mist with Midnight text in dark mode.
- The page sets the CSS `color-scheme` to match the mode, so Chrome's own parts (scrollbars, date and time pickers, the checkbox and select controls) follow it too.

**The Dark mode switch** (R25)

- A `<button role="switch">` with the visible label "Dark mode" and `aria-checked` set to the current mode. It sits at the foot of the sidebar panel, under the five links. Space and Enter toggle it, as for any button.
- The track is Sea Mist when off and Sea Green when on, with a Midnight knob, so it has the same look in both modes. The word "Dark mode" is always shown, so colour is not the only signal (R21).
- It has the usual focus ring.

## 4.9 Frontend structure

Dark mode (R25):

- `theme.ts` reads and saves the choice. It is kept in the browser's `localStorage` under the key `accountable-theme`, as `light` or `dark`. A missing or unknown value means light. If `localStorage` cannot be read or written, the switch still works until the page is closed, and nothing is shown as an error.
- A small script in `index.html`, before the app loads, reads the saved choice and sets `data-theme` on `<html>`. The page then opens in the right mode with no flash of light mode (R25). It is the only script in `index.html` besides the app's entry point.
- The switch sets or removes `data-theme`, saves the choice and tells the Dashboard charts to read their colours again (4.8). Nothing else in the app knows the mode.
- Nothing is sent to the backend. The backend and the API do not change.

## 5. Design decisions

22\. **Dark mode colours.** The brand skill gives the dark page (`#04232E`), pure black panels and Sea Mist as the ink, and they are used as given. The rest of the dark values in 4.8 are added to pass the contrast rules. Won becomes `#2C7D96`, a lighter Midnight, because Midnight barely shows on the dark page; it keeps white text and still reads as the end of the pipeline, not as an alert.

23\. **Dark mode lives in the tokens.** Both modes give values to the same tokens in `tokens.css`, switched by `data-theme` on `<html>`. Components use tokens only, so a colour changes in one place and no component checks the mode. The charts read the tokens too (4.8).

24\. **The choice is kept in the browser.** `localStorage` needs no backend change and fits one person on one computer. A choice kept on the server, for several people or several browsers, waits for sign-in. Following the computer's own dark mode setting is not built: light stays the default until the person chooses.
