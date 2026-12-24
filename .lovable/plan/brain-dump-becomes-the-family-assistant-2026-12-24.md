# Brain dump becomes the family assistant

## Goal

Turn the existing Brain dump into one assistant page that listens, answers from the family's own information, proposes changes for review, and sets real reminders. The current data store, family sync and Warm Hearth look stay. No second database is added.

## What I found in the app today

- Brain dump is a pop-up with three kinds of action (shopping, calendar, to-do). The spoken words are never shown. It sends only today's date, the family's names and the list names.
- Its "Confirm and add everything" button has stray text inside it from an earlier outside change and needs repair.
- Reminders exist on events, but only fire while Home Base is open. Nothing can wake a closed app yet.
- A routine itself syncs between devices. The steps ticked today are saved only on the device where they were ticked, so another device shows the routine as untouched.
- There is no privacy policy page and no consent step.
- Children's feature access already exists (Brain dump is off for children by default).

## Build order

### 1. Fix first

- Repair the confirm button.
- Routines: move "steps ticked today" into the synced family data, carry over ticks already on each device, and add a test that two devices merge them. Confirm in the browser with two devices before moving on.

### 2. The assistant page and where it opens

- Brain dump becomes a full page ("Brain Dump") instead of a pop-up, opened from More, Simple view and Add.
- Settings gains a choice to pin "Brain Dump" to the bottom bar, swapping one of the four spots; never a fifth.
- The microphone appears only on this page. The four shortcuts (event, task, grocery, to-do) stay in Add.
- Terracotta only on the microphone while it is live; Save and Agree are sage.

### 3. Consent and privacy

- Before the first recording or request: a short screen saying what is sent (your words or recording, plus the family information needed to answer), to whom (OpenAI models, reached through Lovable's AI service), and why. Agree is required to continue.
- A new Privacy policy page, linked from that screen and from Settings.
- Settings gets "Assistant permission" to withdraw; withdrawing also clears the saved conversation on that device.
- The budget connection token is never included in anything sent; a test enforces this.

### 4. Voice and typing

- Hold to talk, up to 5 minutes. Slide left while holding to cancel, with text on the recording bar with text "Slide to Cancel".
- After speaking, Send straight to the assistant.
- Draft text survives window resizing and rotation. The screen stays awake while recording.
- Typing is always available. If the microphone is refused, the page explains how to turn it on for this browser.

### 5. What it knows and can do

- Answers from and proposes changes to: calendar, groceries and lists, to-dos, chores, routines, stars, rewards, meals, leftovers, holidays, saved places, people and the babysitter guide.
- Follow-ups such as "move that to Friday" work; the conversation is kept on the device only.
- When two records match, it asks which one. It never makes up a date, place, weather or zmanim; it uses only what the app already has or says it does not know.
- Budget: answers only, no changes. It never sends texts or emails.

### 6. Catch-every-item rules

- Everything mentioned is proposed, including "we're almost out of", "I think we should", "would be nice".
- Running out of something: grocery item. "Chicken Saturday": meal plan.
- Family activity with a named day: calendar; morning 9:00, afternoon 14:00, evening 19:00.
- "The kids should clean": one chore per child, 1 star.
- Errand or idea with no day: undated to-do.
- A day name means the next one after today.
- Anything it cannot add is named with the reason. A mentioned expense gets "this wasn't recorded".

### 7. Review before saving

- Every item has a checkbox, ticked by default; tapping the row toggles it; the button reads "Save N selected".
- A grocery item already on the list shows "Already on the list" and is not added again.
- Deleting, removing a person, spending stars and sharing the sitter guide each get their own confirmation that names the item. A vague request never shares.
- On a child's device: only that child's chores, routines and stars; no budget, no share links. Enforced in the app and again on the server.

### 8. Reminders

- "Remind me two hours before" creates a notification tied to the event. Moving the event moves it; deleting the event cancels it.
- The event screen gets a "Remind me" switch next to the existing Reminder choice. The event still saves if notifications are refused.
- Notifications arrive even when Home Base is closed. A notice explains that on iPhone/Android this needs Home Base added to the Home Screen.

### 9. Checks before I call it done

- Tests for each rule in sections 5 to 8, taken from your wording, added beside the existing 200.
- The acceptance sentence, run in the browser on phone and desktop: the preview must show the haircut next Thursday 4 PM with a two-hour reminder, four groceries, Friday's salmon dinner and three undated to-dos, and the reply must say the $45 wasn't recorded.
- A real notification delivered to a closed browser tab.
- Memory updated: the words are now shown and editable, replacing the old rule.
- Going forward, anytime you finish or are working on a build request and there could potentially be better ways to do it on a very practical level, offer me 3 options to what I prefer. This concept should be just like [Rork.com](http://Rork.com) (AI).

## Technical details

- Client stays in `public/js` (`app.js`, `braindump.js`, a new pure `assistant.js` for rules and the review model, `access.js` for child limits); server stays in `src/routes/api/brain.ts` and `src/lib/braindump-ai.server.ts`.
- `/api/brain` gets two steps: `transcribe` (returns the words) and `ask` (text, recent turns, trimmed family context). The strict output schema grows to kinds: shopping, event, todo, meal, chore, routine, reward, stars, leftover, holiday, place, person, sitter, plus `update` / `delete` with a target id, `reminder_minutes`, `skipped[]` (name + reason) and `clarify`. The client validates every action in `cleanPlan` and applies changes through the existing store calls; the model never writes.
- Context is built on the device from the decrypted family data, sized per request, and excludes tokens, passcodes and share links. A child request carries the member id and the server rejects other kinds.
- Routine ticks: a new synced collection keyed by day, merged by newest change, with old days pruned.
- Reminders: web push. `sw.js` gains `push`. Two tables in the existing Lovable Cloud database, reachable only by server code: push subscriptions and due reminders (family id, event id, fire time, text encrypted with the family key). The service worker decrypts the text on the device; if it cannot, it shows a plain "Home Base reminder". A managed schedule runs every minute against `/api/public/jobs/send-reminders`; a run can start up to about 10 seconds after the minute. Sending uses Web Crypto so it runs on the published server; signing keys are stored as project secrets.
- Recording: lower-bitrate audio so 5 minutes stays under the existing 8 MB limit; Screen Wake Lock where supported.
- AI calls keep the current models and run to completion with no timers.

## Trade-off to know

Family data is encrypted on your devices today. To answer questions, the assistant must send the relevant readable information to the AI for that one request. Nothing is stored there by Home Base, and the consent screen says this plainly.

## Not in this plan

- The remaining Warm Hearth screens (Meals final pass, Holidays, Fun, Babysitter, More, Settings) and the Costco / Instacart / Shipt shopping check stay on the task list.
- Brain dump photo input and coupon scanning stay as they are.