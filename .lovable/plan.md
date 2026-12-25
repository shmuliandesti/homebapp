# Practical household upgrades

## Goal
Keep Home Base’s fuller lettering, warm ivory background, sage cards and simple navigation. Add the requested household tools inside the existing screens, with no second database and no extra bottom-bar tabs.

## Confirmed starting point
- Lists already shows all its list rows, but custom lists are capped at three. Its PDF action currently shows a coming-soon message.
- Events already have Repeat, Notes and Remind me. Add Location there; add Repeat, Notes and Remind me to to-dos.
- Recipes already store meat/dairy/pareve types, but the recipe library currently filters only by category.
- Birthdays & dates supports Birthday, Anniversary and Other, with an optional Hebrew-calendar anniversary calculation. Yahrtzeit needs its own date rules, not the birthday calculation.
- Closed-app event reminders already use encrypted reminder payloads and a once-a-minute scheduler. Morning summary still uses an open-app timer and device-local preferences.
- The family’s collections are saved in its existing encrypted document. Templates will use that same sync system.

## 1. Lists and Templates
The Lists page will look like this:

```text
Lists
  Groceries
  Each custom list — all visible
  To-dos
  New list

Templates
  Friday checklist       Use template
  Pantry staples         Run check
  Your saved templates
  New template
```

- Allow ten custom lists, in addition to Groceries and To-dos. No preview cutoff, carousel or “show more”; the page scrolls naturally.
- Put Templates beneath the lists, as requested.
- Add “Save as template” to list actions. Save item names, quantities and categories, but not completion ticks or old reminder times/dates.
- “Use template” asks for the new list’s name and creates an independent copy with unchecked items and fresh IDs. Editing, organizing, checking or deleting the copy never changes the template.
- Edit the original only through an explicit “Edit template” action. Template deletion names the template and does not delete existing copies.
- Friday checklist starts with editable suggested items, clearly presented as suggestions, not religious instructions. No automatic weekly copy.
- At the ten-list limit, keep templates usable for viewing/editing and pantry checking; explain that a list must be removed before creating another copy. Never overwrite a list silently.

## 2. Pantry staples and weekly nudge
- Pantry staples lives in Templates and can be edited or copied like other templates.
- “Run check” opens a fresh, temporary check: tick what you are out of, then tap “Add N to Groceries”. Here a tick means “need this”, not “done”.
- Merge with existing open groceries instead of duplicating them; do not modify the master template.
- Add a weekly reminder switch with a day and time chosen in the app. It reminds you to run the check; it never orders groceries or automatically adds all staples.
- Tapping the notification opens the pantry check. Turning the switch off cancels future nudges.

## 3. Share/Export on every list
- Replace PDF labels and the coming-soon action with “Share/Export”. Include Groceries, store-connected lists, custom lists, To-dos, holiday preparation lists and templates.
- Show a small sheet with “Share as text” and “Share or save PDF”. Default to open items; offer “Include completed items”. Templates export their master items without working-copy ticks.
- Text includes the list name, category headings and readable item lines; to-dos can include their visible due date and assignee.
- PDF is a clean, printable checklist with the list title, category headings and generous space. Long names wrap; long lists continue across pages without clipping.
- Use the phone’s share menu when supported. Otherwise offer Copy text or Download PDF. On iPhone, file sharing can offer Save to Files. Prepare the file before the final share tap to preserve browser permission to share.
- Support selecting several lists from the Lists page for one combined text/PDF snapshot.
- Sharing is explicit and produces a snapshot only: no live link, no external edit access, no automatic sending, no uploading family data to a PDF service.

## 4. Yahrtzeits
- Add “Yahrtzeit” to Birthdays & dates when Jewish features are on.
- Store the person’s name and confirmed Hebrew date of passing; allow conversion from a known civil date with an explicit after-sunset choice. Show the converted Hebrew date for confirmation.
- Calculate observances using dedicated yahrtzeit rules, including leap years, Adar and variable-length months. Verify those rules against documented calendar behavior before implementation; never reuse birthday rules blindly.
- Where observance depends on family custom, expose a small “Observance options” section rather than guessing or presenting a religious ruling.
- Show a respectful label and upcoming date, never “turns N”. Include an optional reminder, including the preceding evening, with an explicit time rather than an invented sunset.
- Keep the record saved if calendar lookup or notifications are unavailable; explain when the next observance cannot yet be calculated.

## 5. Event location and fuller to-dos
### Events
- Add an optional Location/address field. Save and sync it with the event.
- Tapping the address opens Google Maps for directions using the typed destination. No address suggestions, embedded map, Google account connection or Google Calendar sync.
- Keep the current Repeat, Notes and Remind me controls and existing recurring-event behavior.

### To-dos
- Add optional Notes, Repeat and Remind me inside the existing editor; list rows remain compact.
- Support daily, weekly, monthly and yearly repetition with an optional end date, reusing established calendar recurrence conventions.
- Completing a repeating to-do creates its next due instance with fresh completion state. Reopening it must not create another duplicate; overdue completion advances to the next future scheduled date, not a backlog of copies.
- Repeating to-dos require a due date. A reminder requires a chosen date and time; undated ideas remain allowed without either.
- Notes and reminders remain attached when a task is organized or reassigned. Moving the due date moves its reminder; completion/deletion cancels it.
- Preserve the short date format “Tue, Dec 22”. If notification permission is refused, save the to-do normally and explain that its notification is off.

## 6. Prep Ahead for meals
- Add a quiet “Prep Ahead” option to a planned meal’s editor: a short instruction and a chosen reminder date/time, such as “Thaw chicken” the evening before.
- Show a small indicator only when configured, not another card on every meal.
- Link the reminder to the meal plan, not the recipe, so reused recipes do not share reminders accidentally.
- Store the offset from the planned day so moving a meal moves its prep reminder. Ask before carrying reminders into copied meal plans; clear them when a meal is deleted.
- Undated meals can retain a prep note but cannot schedule a relative notification until a day is chosen.

## 7. Meat / Dairy / Pareve filters
- Add All, Meat, Dairy and Pareve chips to Recipes and the recipe picker inside Meals, alongside the existing category filter.
- Show these only when Kosher / Jewish features is on. Turning it off removes the filter and resets any hidden type selection without erasing recipe types.
- Keep existing internal “pareve” values and use one consistent visible label. Do not infer a kosher classification from ingredients or hide unclassified recipes from All.

## 8. Closed-app morning summary and new reminders
- Extend the existing encrypted web-push system for morning summary, pantry nudges, to-do reminders, yahrtzeits and meal preparation. Keep event reminders intact.
- Morning summary keeps its existing on/off and time controls, with concise events, planned meals, chores and use-soon leftovers. Add Friday candle-lighting information only when Jewish features are on and a verified time is available.
- Device-specific summary/nudge choices must not send notifications to every family device or be erased by another device’s sync. Add recipient-aware scheduling and separate device jobs from family event reminders.
- Keep family content encrypted; the scheduler receives timing and encrypted wording, never the family key. Locking/signing out clears the reminder key and unsubscribes the device.
- Build future summaries on the unlocked device and refresh the rolling schedule on changes/opening. Initially schedule 30 days ahead, show when the schedule needs refreshing, and clearly state that summaries reflect the last synced plan. The server cannot read the encrypted family document to regenerate fresh summaries indefinitely.
- Do not silently replace this privacy model with readable family data. Push delivery is best-effort, not an exact-time alarm: the scheduler runs each minute with a small delivery spread.
- Notifications need permission and family sync. On iPhone/iPad, explain the Home Screen requirement. Save every item even when notifications are refused.

## 9. Brain Dump quick wins
- Extend the current assistant, not a second assistant: support event addresses, to-do notes/repeat/reminders, Prep Ahead and explicit requests to copy a named template.
- Provide all ten custom lists and templates as minimal context rather than the current eight-list slice.
- Examples: “Use my Friday checklist for this week”, “Add milk from my pantry check”, “Dentist at 123 Main Street”, “Remind me Thursday evening to thaw Friday’s chicken”.
- Keep checkbox review and Save N selected. Clarify ambiguous template names, dates, prep times and destinations; do not invent them.
- Never automatically share/export from a vague request. No budget token, automatic messages or broadened child access.

## Technical implementation and order
1. Add pure template-copy, export-snapshot, recurrence, prep-reminder and notification-planning helpers with tests in the existing plain-JavaScript structure.
2. Extend the existing synced document with a templates collection; add only the fields needed on events, to-dos, dates and meal plans. Preserve existing documents, merge behavior, tombstones, backups and routine ticks.
3. Raise the list cap and add Templates beneath Lists; wire independent copies and pantry checks.
4. Implement client-side text/PDF generation and native share/download fallbacks, using an embedded Unicode-capable font and text-based page layout rather than screenshots.
5. Add event/to-do/date/meal editor controls and recipe filters.
6. Extend existing push storage and handlers only as needed for recipient-specific preferences/jobs; inspect the current managed schedule before changing its target or timing. Keep the existing authenticated scheduled route.
7. Extend Brain Dump’s pure rules, strict response schema, context and save paths through its existing Gateway SDK route. Reuse consent and child restrictions.
8. Verify all paths, update roadmap, and commit only after checks pass.

## Acceptance checks
- Copy Friday checklist twice; edits and ticks in one copy leave the other copy and original untouched, including after cross-device sync.
- Create ten custom lists; all appear. An eleventh or template copy at capacity explains the limit without data loss.
- Pantry check adds only selected missing items, without duplicates. Weekly reminder changes/cancellation affect only the intended device.
- Share every list type as text and PDF; verify actual downloads, readable multi-page output, long names and non-ASCII text. Canceling sharing changes nothing.
- Repeat to-dos advance once only; notes, dates, people and reminders survive sync and Organize.
- Event destination opens the correct Google Maps link; moving/deleting events and meals moves/cancels their reminders.
- Check documented yahrtzeit edge cases and that birthday wording never appears.
- Turning Jewish mode off hides/reset filters; turning it on restores access without changing saved recipe classifications.
- Test Brain Dump’s new requests through the real assistant and check selected saves.
- Check phone and desktop layouts, fresh build output, the existing Home Base test suite and new rule tests. Verify real notification delivery on an installed phone after publishing; sandbox checks cannot prove closed-app delivery.
