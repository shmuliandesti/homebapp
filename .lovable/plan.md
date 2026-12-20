# Replace the Home Base screens with the approved Warm Hearth boards (05–23)

## Goal

Every screen is rebuilt from its board: same layout, order, navigation, cards, controls, spacing, type and colors, on phone and desktop. Everything Home Base does today keeps working with the family's real data. No new design ideas, no mixing in boards 01–04.

## Why earlier rounds fell short

The earlier rounds restyled and rearranged the existing screens. The side-by-side sheets show the result: the right colors and fonts, but screens that are still organized the old way. This round starts each screen from its board and moves the existing features into it.

## Differences confirmed on the comparison sheets

Checked so far on sheets 07, 11, 12, 15, 18 and 21:

- Home (07): the app adds "Today's details" and "Add" links beside Simple view; the desktop page is a narrow column instead of the board's wide window with the greeting on the left, people on the right and three tiles per row.
- Calendar (11): the app has an extra month row with a Today button and a folded "Month at a glance" between the day strip and the Add event button; the board goes tabs, week strip, day card, Add event.
- Add event (11): the app uses a text box, name chips, an "All day" tick box and browser date and time controls; the board is one card of rows (Title, Date, Time, For, Repeat, Reminder, Ends), each showing its value and an arrow, with the menu bar still visible.
- Chores (12): the app has four tabs, a "By person / By schedule" switch and tasks grouped in per-person cards; the board has three tabs (Tasks, Routines, Done), one plain task list, an Add task button and an "Open Kid mode" link.
- Routines (12): the app lists routines as rows; the board shows a routine card opened to its steps, each with a check circle, and an Add routine button.
- Rewards (12): the app shows a tab bar and small per-child circles on each reward; the board has star cards per child, reward rows with a Redeem button and a progress bar, Add reward, and a folded "Redeemed history".
- Money (15): the app has four tabs, a "Budget details" fold, an "Assigned funds & alerts" row and grouped categories with bars; the board has a "Connected budget" card with Refresh, the month summary, three tabs, simple category rows ("$200 left") and an Add spending button, with Activity and Accounts as their own screen.
- Settings (18): the first screen is close; the "Lock / sign out" row and the icons differ, and "This device" still needs its board layout.
- Setup (21): the app asks for parents and children on the first form; the board's form is family name, passcode, ZIP code, a Kosher switch and Create family.

Sheets 05, 06, 08, 09, 13, 14, 16, 17, 19, 20, 22 and 23 get the same written check as the first step of their screen.

## Owner's added requirements (Dec 20)

1. Visual fidelity is a requirement. A screen is not done because its colors and fonts are right. Each screen is compared with its board on: overall proportions, section placement and order, card widths and heights, grid arrangement, margins and padding, type sizes, button size and position, menu placement, icons and their alignment, borders, corner rounding and shadows. The old screen organization must not remain underneath the new styling.
2. No feature is lost. Every capability and workflow in 10-original-features-map.md stays reachable and working, even when a board does not show it.
3. Data and logic are protected. No unnecessary change to database tables, stored family data, sign-in, permissions, encryption, sync, outside connections, business logic or existing action handlers. The screens are rebuilt around the working app.
4. Each screen is checked side by side with its board at 390 x 844 and at 1280 x 1800, separately, and its differences are corrected before the next screen starts. The app is corrected, never the reference.
5. The 187 tests are kept. They may be updated for new screen structure, never removed to make the run pass. Real workflows are exercised: create, edit, complete and delete items, family setup, shopping, calendar events, rewards, budget access, Kid mode, backup and restore, and every relocated feature.
6. Done means: old layout replaced, all approved screens built, phone and desktop match their boards, every original feature reachable, family data intact, and the app works as a real product.

## Build order

Each step ends with a fresh side-by-side of that screen against its board, at phone and desktop size, before moving on.

1. Shared frame: top bar, phone menu bar (Home, Calendar, Lists, More), desktop top menu, page title block, cards, rows, buttons, tabs and people circles, built once to board measurements and reused everywhere. The stacked style layers from earlier rounds are removed so old layouts cannot leak through.
2. Welcome, Setup, Join, and the Add panel (21, 23).
3. Home and Simple view (05, 06, 07, 20).
4. Calendar and the event screen (11).
5. Chores, Routines, Rewards and Kid mode (12, 20).
6. Lists, Groceries, To-dos, store shopping, custom stores and item editing (09, 19, 22).
7. Meals, Recipes, Shabbos meals and Leftovers (13).
8. Money (15).
9. Holidays and Zmanim (14), Fun (16), Babysitter (17).
10. More, Settings, people, backups (08, 18, 23).
11. Full feature pass against 10-original-features-map.md, then a new set of side-by-side sheets saved to Files.

## Where features go when a board does not show them

- Home: "Today's details" and "Add" move out of the link row; details open from the Today card, and Add sits in More and on each page's own Add button.
- Calendar: moving between months and the full month grid live inside the Month tab; the Today jump sits in the week strip.
- Event screen: each row opens its existing picker. All-day sits in the Time row; choosing people sits in the For row; Hebrew dates, repeat rules and reminders keep working as they do now.
- Chores: grouping by person or by schedule moves into the people circles and a sort choice in the list header; Rewards is reached from its Home tile and More, as on the board.
- Money: the fourth tab ("My budgets"), budget details and assigned-funds alerts move behind the summary card and "Manage connections"; YNAB, Plaid, SimpleFin and manual entry are unchanged.
- Setup: parents and children are entered on a "Who's in the family" step right after Create family, so the first form matches the board.
- Anything else found during a screen's check is handled the same way and listed in the final report.

Where a board shows something Home Base cannot do (for example a control with no feature behind it), it is left out rather than faked, and listed in the final report.

## Acceptance checks

1. Each screen's side-by-side shows the same sections in the same order with the same controls as its board, on phone and desktop.
2. The menu matches the boards on phone and desktop.
3. Every item in the feature map is reachable and works; the existing 187 tests pass, with tests updated only where they check old screen structure.
4. Add, edit, complete and delete flows, shopping in separate tabs, Simple view, Kid mode, backup and restore are exercised in the running app.
5. Screens show the family's real data; names and amounts on the boards are examples only.

Not covered by these checks: live budget connections and outside lookups (nearby stores, activities) depend on outside services and are reported separately.

## Technical details

- The app stays the original plain JavaScript in `public/js/app.js` and `public/styles.css`; no move to React, and no changes to the server code, storage, encryption or sync.
- View functions are rewritten per screen; data functions, action handlers and sheet logic are reused, with new actions only for new navigation (row pickers, setup step two).
- `public/styles.css`: the appended Warm Hearth layers are consolidated into one section built from the existing color and type tokens.
- Icons in `public/js/icons.js` are redrawn to the boards' line style where they differ.
- Tests: `bun run test:homebase`; browser checks at 390x844 and 1280x1800 with the existing sample-family scripts.
