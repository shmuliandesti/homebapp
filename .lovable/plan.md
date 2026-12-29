# Screenshot palette and Nunito Sans theme

## Goal
Apply the uploaded palette and Nunito Sans across Home Base as a visual-only theme update. Do not change layouts, spacing, features, data, navigation, routes, interactions, or business logic.

## Palette
Use the screenshot's exact values in the active original stylesheet's token block:

| Role | Color | Main use |
| --- | --- | --- |
| Warm ivory | `#F8F6EF` | Main background |
| Pale sage | `#E8EEE4` | Navigation and section surfaces |
| Soft sage | `#A8B99A` | Highlights and accents |
| Deep sage | `#526B55` | Buttons and active states |
| Clean white | `#FFFFFF` | Cards and surfaces |
| Soft natural beige | `#D9C7A6` | Small decorative accents |

- Map the existing background, card, brand, brand-soft, brand-deep, hero, surface, selection, focus and decorative tokens to these roles rather than introducing a parallel theme.
- Re-tone existing decorative section colors, including Shabbos and other pastel accents, into the sage/beige family while preserving their meaning and all existing functionality.
- Keep readable text and muted-text colors with sufficient contrast against ivory, white and sage surfaces. Keep genuinely functional colors such as destructive/error states and external store branding recognizable; their surrounding surfaces still use the new palette.
- Replace remaining page-specific color literals where practical, including the privacy page, fallback/error screens, browser theme color and manifest colors. Do not alter image pixels or add new imagery.

## Typography
Use the coordinated font pairing from the uploaded notes:

- **Nunito Sans — primary:** main page titles and headings, welcome greetings, section headings, card titles, family-oriented content and Brain Dump conversational messages.
- **DM Sans — supporting:** sidebar and navigation labels, buttons and action controls, dates and times, form fields and input labels, small metadata and secondary interface text.
- Load Nunito Sans and DM Sans instead of Lora and Nunito. Make the heading/body tokens Nunito Sans and add a shared supporting UI font token for DM Sans.
- Replace direct Lora/serif and Nunito references with the shared tokens or the matching Nunito Sans / DM Sans stacks, including the privacy page. Leave the store wordmark's logo-specific lettering alone.
- Preserve existing font sizes, weights, line heights, letter spacing and layout so this remains a font/color change only.

## Technical approach
- Edit `public/styles.css`, the active stylesheet for the original app. Do not introduce Tailwind or change the unused Tailwind theme to accomplish this.
- Update the Google Fonts links in `src/routes/index.tsx` and `src/routes/privacy.tsx` to load Nunito Sans and DM Sans, and update the root fallback font and `theme-color` metadata.
- Update `public/manifest.webmanifest` to the warm ivory background/theme color.
- Replace inline color literals in the privacy and fallback screens with the matching palette values or shared CSS variables where practical.
- Bump the existing stylesheet cache marker only as needed so the new theme loads; no feature code changes.

## Verification
- Run the original Home Base test suite; no behavior or test expectation should change.
- Check the running app at desktop and phone widths on Home, Meals, Brain Dump, Lists and an open dialog.
- Confirm headings and family content use Nunito Sans, supporting UI uses DM Sans, and the main background, cards, navigation, buttons and accents resolve to the screenshot colors.
- Compare the screens for unchanged layout and controls, and check text contrast on the new sage and beige surfaces.
