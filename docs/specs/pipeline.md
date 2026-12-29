# Pipeline

The board, moving cards, and the totals. Part of [the spec](../spec.md), which has the index.

## Requirements

**R15. Board layout and moving cards.** The Pipeline shows six columns, one per stage, in this order: New, Qualified, Proposal, Negotiation, Won, Lost. The six columns fit on one screen at 1280 px wide, with no sideways scrolling.

- Drag a card to another column to change the deal's stage. The card takes that stage's usual probability (R13).
- Drag a card within its column to change its place. Its probability does not change.
- A card can be dropped anywhere in a column: above, between or below the other cards. It stays where it was dropped, including after a refresh.
- A keyboard user can do the same. Space picks up a card. The arrow keys move it between columns and places. Space drops it. Escape cancels. After each move, the screen reader says where the card is now.
- If the server refuses a move, the card goes back to where it was and a message says the move did not save.

**R16. Adding deals, totals and late cards.**

- Each column has an Add deal button. A deal added there starts in that column's stage, at the bottom of the column.
- Each column header shows the number of deals, their total value and their expected revenue.
- The board header shows the same figures for the open deals only (New to Negotiation).
- The totals and expected revenue change as soon as a card moves.
- Late deals show the Late marker on their cards (R6).
- Another person's changes show when the board next loads: on a visit, a reload, a move, or coming back to the browser tab.

## 4.5 API

| Method and path | Purpose |
|---|---|
| GET /api/pipeline | The board: six columns in order, each with its deals in order, and the totals (R16). |
| POST /api/pipeline/move | Body: `deal_id`, `stage`, `position` (0 is the top of the column). Moves the card and returns the whole board. |

## 4.7 Screens

**Pipeline**: heading "Pipeline", then a panel with the open totals (open deals, open value and expected revenue). Six lanes, one per stage, sit on the page background. Each lane header is a pill in the stage colour with the stage name and the deal count. Under it are the lane's value and expected revenue, then an Add deal button, then the cards. A card is a panel and shows the deal name (a link), the organization, the value, the probability, the close date and the Late marker if late.

## 4.9 Frontend: moves on the board

- The pipeline is the exception to waiting for the server. A card move changes the board at once. `board.ts` computes the new board, then the move is sent, and the server's board replaces the local one. Only the reply to the latest move replaces the board, and never during a drag. Moves that overlapped end with a fetch of the server's board. If the server refuses the move, the board returns to its earlier state and a message says the move did not save.
- Keyboard moves on the board use dnd-kit's keyboard sensor for Space, Space and Escape. Each arrow key moves the card one place or one column on the board itself (`keyboardTarget` in `board.ts`), and the move is announced in dnd-kit's live region.

## 4.10 Backend: pipeline move

Pipeline move (`POST /api/pipeline/move`), in one transaction:

1. Load the deal and note its current stage and position.
2. If the stage changes:
   - set the probability with `probability_after_stage_change` (R13);
   - if the target is Won or Lost, set the close date to today (R14);
   - set who last changed the deal (R27);
   - add a stage change row (R12);
   - if the target is Won, make the main contact a customer when it is a lead or qualified (R14).
3. Remove the card from its old column. Renumber the old column's positions from 0.
4. Insert the card into the target column at `position`, clamped to the column's range. Renumber the target column's positions from 0. Each column is renumbered in one statement, so a long column doesn't mean many trips to the database.
5. Return the whole board.

A move within the same column runs steps 3 and 4 only.
