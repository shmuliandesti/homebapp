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
- Load **Nunito Sans** instead of Lora and Nunito.
- Make both the body and heading font tokens use Nunito Sans, including page titles, cards, dialogs, Brain Dump, Meals and the privacy page.
- Replace direct Lora/serif and Nunito font references with the shared Nunito Sans tokens or the same Nunito Sans stack. Leave the store wordmark's logo-specific lettering alone.
- Preserve existing font sizes, weights, line heights, letter spacing and layout so this remains a font/color change only.

## Technical approach
- Edit `public/styles.css`, the active stylesheet for the original app. Do not introduce Tailwind or change the unused Tailwind theme to accomplish this.
- Update the Google Fonts links in `src/routes/index.tsx` and `src/routes/privacy.tsx` to Nunito Sans, and update the root fallback font and `theme-color` metadata.
- Update `public/manifest.webmanifest` to the warm ivory background/theme color.
- Replace inline color literals in the privacy and fallback screens with the matching palette values or shared CSS variables where practical.
- Bump the existing stylesheet cache marker only as needed so the new theme loads; no feature code changes.

## Verification
- Run the original Home Base test suite; no behavior or test expectation should change.
- Check the running app at desktop and phone widths on Home, Meals, Brain Dump, Lists and an open dialog.
- Confirm computed body and heading fonts are Nunito Sans, and that the main background, cards, navigation, buttons and accents resolve to the screenshot colors.
- Compare the screens for unchanged layout and controls, and check text contrast on the new sage and beige surfaces.
