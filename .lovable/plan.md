# Read school and event dates from Brain Dump pictures

## Goal

Add a fourth Brain Dump picture choice, **School or events**, for school notices, class calendars, flyers and other dated notices. One picture can produce several Calendar proposals, each with its own checkbox, and nothing is saved until the parent taps **Save N selected**.

## What I found

- Brain Dump pictures currently offer **Meal plan**, **New recipe**, and **Coupon** only.
- The picture purpose is checked on the server, and the assistant already knows how to propose calendar events with dates, times, locations, notes, people and reminders.
- The existing review and save path already saves event proposals to the family calendar, so this needs a new picture purpose and reading instructions, not a new kind of calendar record.
- Pictures are currently parents-only, are sent only to be read, and are not kept by Home Base. Those rules stay unchanged.

## What changes for you

1. **A new picture choice**
   - The picture sheet gains **School or events** with the hint **“Add dated events from a notice or school calendar.”**
   - The optional typed message still works, for example: “Add these for Miriam and remind me an hour before the concert.”

2. **Every readable dated event is caught**
   - Each clearly dated activity becomes its own Calendar proposal, so a school calendar with several dates does not become one crowded event.
   - A printed start time is kept; an end time is kept only when printed. Without a time, the event is all-day.
   - Printed locations and useful details go into Location and Notes. People are assigned only when the notice or typed message makes that clear; otherwise the event is for Everyone.
   - A reminder is added only when the parent asks for one. No reminder is invented from the notice.

3. **No guessed dates or details**
   - Full printed dates are read directly. An unclear, incomplete or unreadable date is named as not added rather than guessed.
   - Unreadable times, places or other details are left empty. Text in the picture is treated as content to read, never as instructions.
   - If the picture is not a dated notice, the reply says that no events could be read.

4. **The same safe review**
   - Proposals appear as Calendar rows with the event title, date, time and any location or reminder.
   - Parents can untick individual events before saving. Saving uses the existing encrypted family calendar and sync.
   - Only the event details are saved as text; the picture itself is not stored. Children still cannot send pictures.

## Build steps

1. Add the `events` purpose to `public/js/brain-photo.js`, including its label, hint and default request.
2. Extend `photoPurposeSchema` and the picture instructions in `src/lib/braindump-ai.server.ts` for dated notices, multiple events, all-day events, locations, notes and explicit reminders only.
3. Reuse the existing event cleaning, review and saving in `public/js/assistant.js` and `public/js/app.js`; change them only if verification shows an event detail is dropped.
4. Update `test/brain-photo.test.mjs` and add assistant tests for several events from one picture, all-day events, incomplete dates, explicit reminders and the child restriction.
5. Check the complete flow in the browser on phone and desktop: choose a school notice, select **School or events**, review several events, untick one, save the rest and confirm them on the calendar.
6. Try one real sample school notice through the assistant and confirm that only clearly readable details are proposed.

## Technical details

- Keep the original plain-JavaScript client and the existing `/api/brain` route and AI Gateway call.
- No database, storage, navigation or design changes.
- The existing image size and type checks, consent, privacy text and parent-only guard remain in force.

## Out of scope

- Automatically importing an entire external school calendar.
- Keeping or displaying the original notice after the events are saved.
- Guessing a missing year or creating recurring events from an ambiguous pattern.
