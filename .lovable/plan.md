# Home Base in five languages

## Goal
A family picks English, Spanish, Hebrew, Yiddish or Russian when they set up their account, and the whole app appears in that language. They can change it any time in Settings. The translations are part of the app: no translate buttons, no AI, and no credits used when someone picks or uses a language. (Building the feature uses your normal Lovable credits.)

## What people will see
- **Setup:** a language choice comes first: English, Español, עברית, ייִדיש, Русский. The screen changes as soon as one is picked.
- **Welcome and Join screens:** the same choice is available. After joining, the family's saved language takes over.
- **Settings → Family → Language:** changing it updates every family device the next time it syncs. Families already using the app stay in English until they change it.
- **Every app screen:** menus, buttons, forms, messages, empty screens, Settings help, reminders, the morning summary and the babysitter page.
- **Hebrew and Yiddish:** the full layout runs right to left, including menus, arrows, swipes, calendar and pop-ups. Phone numbers, prices, times and web links still read correctly.
- **Dates and terms:** days, months, holidays and zmanim appear in the chosen language. Shabbos and Yom Tov wording still follows the Kosher / Jewish features switch.
- **Yiddish:** everyday Chassidish wording and spelling.

## What stays as it is
- Names, chores, events, recipes, lists and notes stay exactly as typed. Changing language never alters or deletes family data.
- The optional starter meals, chores and rewards are created in the language chosen at setup. For a family already set up, they stay as they are.
- Text from outside services, such as online recipe results and place names, stays in its original language.
- Brain Dump and Organize keep using AI only when someone uses them, as today. Languages add no new AI use.
- The privacy page stays in English for now, because legal wording needs a professional translation.
- English wording, fonts, colors, layouts and features do not change.

## Build order
1. Add the language choice, the saved family setting and the translation system, with English as the fallback.
2. Move the app's wording into it, screen by screen: setup and menus, Home and Calendar, Chores and Lists, Meals, Money, Holidays, Fun, Babysitter, Brain Dump, then Settings.
3. Write the Spanish, Hebrew, Yiddish and Russian wording.
4. Make the layout work right to left.
5. Cover dates, reminders, list exports, starter content, typed times (such as "at 3pm") and grocery sections in each language.
6. Check every main page in all five languages on phone and desktop.

A language appears in the chooser only when its wording is complete, so nobody gets a half-translated app.

## Before you rely on it
I will write the translations, but I cannot replace a native speaker. Please have a fluent speaker read each language, especially the Chassidish Yiddish. Corrections are simple wording changes.

## Technical details
- **Setting:** add `family.lang` (`en|es|he|yi|ru`; missing means `en`) through the existing `setFamily`, inside the encrypted family record. No database change. Keep a device-local copy for the first paint, service worker and signed-out screens.
- **Translations:** new `public/js/i18n.js` with `t(key, values)` and plural rules (needed for Russian and Hebrew), plus one dictionary per language in `public/js/lang/`, loaded only when used. Missing entries fall back to English.
- **Stored values stay stable:** aisle names, meal slots, kinds, categories and similar values remain in English in family data; only their display labels are translated.
- **Dates:** `util.js` currently has English day and month names, uses the device locale in `fmtDate`, and fixes to-do dates to `en-US`. Route all of these through the family language, with built-in Yiddish names because browser support varies. English keeps `Tue, Dec 22`, `Sat` and `Shabbos`.
- **Holidays:** translate Hebcal titles with a built-in list; use its Hebrew text for Hebrew where available. Logic that matches English titles keeps using the original.
- **Right to left:** set `lang` and `dir` on the page. `public/styles.css` has about 194 lines with left/right rules; convert these to logical properties, checking each one. Review `swipe.js`, drag handling and arrow icons. Use `dir="auto"` for family-typed text.
- **Fonts:** Lora and Nunito remain. Add a matching Hebrew-letter font for Hebrew and Yiddish, loaded only for them.
- **Reminders:** both the open-app and closed-app paths must use the same wording. Closed-app text is encrypted before upload, so re-send scheduled reminders after a language change; translate the fallback in `public/sw.js`.
- **Babysitter page:** include the language in the shared snapshot.
- **PDF:** `list-export.js` draws text left to right today; add right-to-left ordering and alignment and verify Hebrew and Russian letters.
- **Typing help:** extend `timeparse.js`, `braindump.js` and `guessAisle` with words for each language, keeping the English behavior.
- **Tests:** keep the existing suite passing in English. Add tests for complete dictionaries and matching placeholders, language fallback, saving and syncing the choice, unchanged family data after a switch, plurals, and dates in each language. Scan for remaining untranslated wording, then run browser checks for layout.
