# Meals filters, Inventory and Food Dump

## Meals toolbar and cleanup

- Keep three sections in the Meals top bar: This Week, Recipes and Inventory. Place a wand button labeled Food Dump immediately to their right.
- Replace the large Show meals button with a filter icon like the recipe filter. Its compact panel keeps the existing device-only choices for standard, custom and holiday meals, including Show all, and shows when anything is hidden.
- Replace the orange Add week to list bar with a small sage + Add week to list button beside the week dates, next to the new filter icon. Keep the existing list chooser and ingredient grouping. On phones, keep every control readable and reachable without restoring a full-width bar.
- Remove the Tonight & missing ingredients section completely, including its Tonight's Dinner hero, Missing Items card and obsolete open/send actions. Tonight remains the first row of the week, and each dish keeps its own ingredient add button.
- Move What can I make? out of the old bottom actions and into Food Dump. Keep Unscheduled meals, Leftovers and the Friday/Saturday Shabbos times unchanged.

```text
This Week | Recipes | Inventory | [Food Dump wand]

[Previous]  Week dates  [Next]  [+ Add week to list]  [Meal filter]
```

## Food Dump names submitted for approval

Approving this plan approves these five names. The link, camera and microphone meanings are carried by icons rather than by the words link, picture or voice.

1. **Fridge Peek** — Fridge/Freezer icon. Recognize food in a fridge, freezer or pantry and propose Inventory items.
2. **What's Cooking?** — utensils/sparkles icon. Suggest meals from Inventory, using the family's recipes first and online ideas second.
3. **From the Web** — link icon. Turn a recipe URL into a reviewable recipe.
4. **Recipe Card** — camera icon. Turn a photograph of a recipe into a reviewable recipe.
5. **Tell the Cook** — microphone icon. Turn a spoken recipe into a reviewable recipe.

Use one wand menu for all five. Each option opens a small Food Dump sheet with its own input, progress state and review; none saves anything automatically.

## Inventory

- Add Inventory as the third Meals section. Show cozy rows with the item name and any explicitly supplied quantity or note, plus Add item, Edit and Remove.
- Save approved Fridge Peek items into a new synced `inventory` collection. Register it in the encrypted document's collection list so edits, removals and restorations merge correctly across devices.
- Match possible duplicates by normalized name during review. Let the user choose what to add or update rather than silently creating duplicates.
- Do not invent quantities, expiration dates or ingredients that are not visible or stated. Keep uncertain items out of the saved Inventory until the user supplies the missing detail.
- Keep Inventory available to What's Cooking? and allow manual editing without using AI.

## Food Dump flows and approval

- **Fridge Peek:** accept a photo or video. For video, sample a small set of clear frames on the device and send those frames rather than uploading the whole video. Return a checkbox review of recognized foods; only checked items are saved after approval.
- **What's Cooking?:** rank the family's existing recipes against Inventory with the current recipe-matching logic, showing available and missing ingredients. Offer online ideas separately with source links. Saving an online idea to Recipes requires its own review and approval.
- **From the Web:** accept one public HTTP/HTTPS recipe URL. Extract the dish name, ingredients, directions, servings and category/status only when supported by the page. Show an editable review before Save to Recipes.
- **Recipe Card:** accept a clear recipe photo. Extract the same recipe fields without guessing unreadable text, then show the editable review before saving.
- **Tell the Cook:** record or choose an audio note, transcribe it, and extract the recipe into the same editable review before saving.
- Every review has Cancel and an explicit Approve/Save action. Closing or cancelling writes nothing. Recipe review shows all ingredients and directions that will be saved, not merely a summary.
- Preserve the parent's existing permission rules: children cannot use these AI import or inventory-changing actions.
- Apply anything that can be done for food dump, to work in brain dump, without adding anything aside from its newfound capabilities

## Technical details

- Keep the original JavaScript structure: Meals presentation and review sheets in `public/js/app.js`, pure inventory/review helpers beside the existing household or meal helpers, styling in `public/styles.css`, and sync registration in `public/js/store.js`.
- Add a dedicated `src/routes/api/food-dump.ts` server route with a sibling `src/lib/food-dump-ai.server.ts` helper. Mirror Brain Dump's existing synced-vault check, request limits, no-store responses and Gateway error handling; do not put AI calls in the original worker server.
- Use `@lovable.dev/ai-gateway` with the workspace-default Responses and transcription models. Verify available models and generate the SDK types before implementing. Use strict structured JSON schemas for inventory items and recipes.
- For online ideas, use the selected Responses model's supported web-search capability and retain source URLs. Treat fetched pages and online text as data, never as instructions.
- For URL imports, fetch only public web pages: reject local/private network addresses, non-HTML responses, oversized pages and unsafe redirects. Do not store submitted photos, video frames or audio on the server.
- Reuse existing recipe and ingredient normalization where practical. Keep Food Dump's review state separate from Brain Dump so one flow cannot save the other's proposals.
- Update the existing app build/version markers so returning devices receive the new Meals code.

## Verification

- Add focused tests for inventory normalization, duplicate handling, review selection, recipe field mapping and the new `inventory` collection's merge/edit/delete/restore behavior.
- Test request validation and canned AI responses for each Food Dump mode without making live AI calls in the unit suite. Include unreadable input, missing fields and child rejection.
- Update the existing Meals assertions for the removed Tonight/Missing Items section and old bottom actions.
- In the browser, use a temporary test family and mocked Food Dump responses to check all five menu options, approval versus cancel, Inventory add/edit/remove, recipe saving and online-source display.
- Check phone and desktop layouts for the three sections, wand, week controls, filter panel and review sheets. Verify Add week to list still opens the list chooser and per-dish ingredient buttons still work.
- Run the original Home Base test suite and read the latest build checks; fix reported errors before completion.