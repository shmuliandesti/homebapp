# Replace "List options" with "🪄 Organize"

## Goal

On every list, the "List options" button goes away. In its place is "🪄 Organize": one tap sorts the open items into categories based on what the items have in common, with "Other" last for anything that doesn't fit. An Undo bar puts the list back the way it was.

## What I found

- "List options" appears on Grocery and on your own lists. It opens a small sheet whose only content is a "Sort by aisle" switch (hidden on Grocery, which is always sorted by aisle).
- Grocery and store lists group items by a fixed set of aisles. Your own lists are either by aisle or one flat list.
- To-dos has no "List options" today. It groups by Today and Later, followed by each holiday's preparation list.
- Nothing else lives in "List options", so removing it loses only the "Sort by aisle" switch, which Organize replaces.

## What changes for you

1. **Grocery, store lists and your own lists**
  - "List options" is removed, along with its sheet and the "Sort by aisle" switch.
  - "🪄 Organize" sits in the same spot.
  - Tapping it groups the open items under category headings chosen from the items themselves (for example Produce, Dairy, Baking, Cleaning), with "Other" always last.
  - Until a list is organized for the first time, it looks as it does today.
2. **To-dos and holiday preparation lists**
  - "🪄 Organize" is added beside the add bar.
  - To-dos are grouped by what they are about (for example Errands, Home, School, Calls), with "Other" last. Each holiday's preparation list is organized inside its own section.
  - Due dates, who it is assigned to, and done/not done never change. The due date still shows on each row.
3. **How Organize behaves**
  - Works immediately, no review step. A short "Organizing…" state shows on the button.
  - An Undo bar appears afterwards and restores the previous grouping.
  - Categories only appear when at least two items share them; single leftovers go to "Other".
  - Items added later sit under "Other" until you tap Organize again.
  - Done items stay in the "Done (N)" bar as now.
  - Swipe to trash (with text "Swipe to Delete"), tapping to edit, usuals, recipe badges and store shopping all stay as they are.
  - The categories sync to the rest of the family's devices.
4. **When it can't run**
  - With fewer than two open items, the button says there is nothing to organize.
  - If the device is offline or the family isn't synced yet, a short message explains why and the list is left untouched.
  - The first time, it uses the same "what is sent" agreement as Brain Dump, since item names are sent to the assistant.

## Build steps

1. Add a small pure module with the organizing rules (what is sent, cleaning the result, "Other" last, single items folded into "Other", undo snapshot) and tests for it.
2. Add the server route that asks the assistant to categorize a list of item names.
3. Remove "List options" (button, sheet, switch, styles) and add "🪄 Organize" to Grocery, store lists, own lists, To-dos and holiday preparation lists.
4. Render lists by the saved categories when a list has been organized; keep today's layout otherwise.
5. Wire Undo into the existing Undo bar.
6. Update the existing test that expects the old menu; run all tests.
7. Check on phone and desktop with the real assistant: organize a grocery list, a custom list and To-dos, confirm "Other", Undo, and that dates and assignments are unchanged.
8. When going into a list and then press back, it should go to the main lists page, not the home page.

## Technical details

- Client stays in the original plain JavaScript: new `public/js/organize.js` (pure), changes in `public/js/app.js` (`groceryCard` area around the `optBtn`, `groceryMenuSheet` removed, `viewTodos`) and `public/styles.css` (`.list-opt` restyled as the Organize button).
- Each item gets a synced `group` field (grocery items and to-dos); a list counts as organized when any open item has one. The existing `aisle` field is left alone, so store shopping and recipe merging are unaffected.
- Server: new `src/routes/api/organize.ts` with `src/lib/organize-ai.server.ts`, calling the Lovable AI Gateway SDK with a strict schema (`groups: [{name, ids[]}]`). Same guard as `/api/brain`: only a family whose vault exists. Only item ids and names are sent; never the budget token.
- The client validates the reply: unknown ids are ignored, missing ids go to "Other", group names are trimmed and de-duplicated.
- Undo stores the previous `group` values for that list and writes them back with a newer time, like the existing delete Undo.
- `localStorage` key `homebase.grocery.byAisle` is no longer read.
- Tests: new `test/organize.test.mjs`; update `test/features.test.mjs` line 142 and 146 (the `grocery-menu` assertions).

## Out of scope

- Renaming or hand-editing categories, and dragging items between them.
- Automatically re-organizing whenever an item is added.