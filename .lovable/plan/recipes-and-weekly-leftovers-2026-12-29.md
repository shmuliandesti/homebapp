# Recipes and weekly Leftovers

## Recipe design

- Refresh Recipes with cozy, elegant rows in the existing warm ivory and sage style. Use balanced spacing—not too compact or too roomy—with readable names, a quiet dish icon and an arrow.
- Put category and status beneath each recipe name, rather than placing status off to the side. Retain serving information where available without crowding the name.
- Remove ingredient-count summaries from recipe rows (not the recipe library and recipe details). Keep the actual ingredients, directions and grocery-list actions available.
- Preserve recipe creation, editing, deletion, category management and existing swipe actions.

## Filter menu

- Replace the current All/Meat/Dairy/Pareve buttons with one filter icon opening a small menu.
- Include category toggles, including No category, and status toggles labeled Parve, Meat and Dairy. Allow multiple selections and combine category and status filtering.
- Initially show all recipes. Selecting several categories or statuses includes any selection within that group; the two groups narrow results together. Clearing selections returns to all recipes.
- Include a separate Show status switch. It starts on for kosher users, displaying status beneath names without filtering recipes automatically.
- Keep status controls and badges limited to kosher users; category filtering remains available to everyone.
- Show when filters are active, provide a clear-filters action, and distinguish an empty library from no matching recipes.
- Apply consistent recipe presentation and filter behavior to the Recipes page and recipe-library sheet. Leave unrelated meal-picker workflows intact.

## Weekly planning area

Below the weekly plan, show two balanced sections:

```text
Unscheduled meals       | Leftovers
Meal ideas              | Saved food + use-by date
Choose day              | Edit / Mark used
Add meal idea           | Add leftover
```

- Place Unscheduled meals on the left and Leftovers on the right on wider screens; stack them on phones.
- Keep undated meal ideas available until scheduled or removed. Do not add expiration dates to meal ideas.
- Show unused leftovers from their made week through their expiration week, inclusively. After that week, omit them from the weekly section without deleting the saved record.
- Use the selected planning week for visibility, so moving between weeks shows the appropriate leftovers without creating duplicate records.
- Show the actual use-by date and retain overdue warnings when appropriate; appearing in the expiration week must not imply food is safe after its use-by date.
- Keep the dedicated Leftovers view and its existing add, edit and mark-used actions available.

## Technical details

- Keep changes in the original JavaScript app: presentation and interactions in `public/js/app.js`, styling in `public/styles.css`, and pure filter/week-visibility helpers alongside the existing meal or household helpers.
- The current recipe records already hold category and kind; leftovers already hold made, useBy and done. Reuse those fields and existing encrypted synchronization. No new table or collection is needed.
- Share row metadata and filtering logic where practical so the page and library do not diverge. Do not change existing reminder delivery rules or food-expiration defaults.
- Update the app's version markers so the refreshed screens reach returning devices.

## Verification

- Add and run focused tests for multiple category/status selections, combined filtering, reset behavior, kosher-off behavior, and leftover inclusion before, during and after its expiration week. Include used leftovers and year-boundary weeks.
- Run the original Home Base test suite.
- Check phone and desktop layouts with long names, missing categories, each status and empty results. Verify filter opening, status visibility, recipe editing and ingredient-to-list actions.
- Check weekly navigation: leftover carryover, expiration-week inclusion, no later-week appearance, mark-used behavior and unchanged meal-idea scheduling.
- Read the latest build checks and fix any reported errors before reporting completion.