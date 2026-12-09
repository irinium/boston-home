# Design system: "Editorial" (T65)

Chosen from the design directions canvas (direction D). Calm and editorial: warm white paper, near-black ink, a teal accent (T67), large photos, serif headings, rounded pills. One source of truth: `src/constants/theme.ts`; screens use the shared components in `src/components` and never hard-code colours or fonts.

## Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | `#F7F5F2` | `#151413` | screens |
| `backgroundElement` | `#FFFFFF` | `#211F1D` | cards, fields |
| `backgroundSelected` | `#F0ECE6` | `#2E2B28` | chips, quiet fills |
| `text` | `#1B1B1B` | `#F4F1EC` | text |
| `textSecondary` | `#5D564F` | `#B9B3AC` | hints, meta |
| `accent` / `onAccent` | `#0ABAB5` / `#1B1B1B` | `#3FD0CA` / `#151413` | primary buttons, selected chips, the active welcome dot, map clusters |
| `accentText` | `#007571` | `#3FD0CA` | teal text on paper: section labels, header buttons, the met-in-video badge (5.1:1 on paper) |
| `accentSoft` | `#D5F2F0` | `#133B39` | photo covers, tags, the "About me" card |
| `sage` | `#4F6F5A` | `#9CC0A6` | a second quiet colour (map pins, the third welcome card) |
| `border` | `#E4DED6` | `#35312D` | hairlines |
| `danger` | `#B3261E` | `#F2B8B5` | errors, destructive actions |

Radius: `small` 10 (fields), `medium` 14 (cards, photos), `large` 24, `pill` 999 (buttons, chips). Spacing is unchanged (4-point steps).

## Type

Literata (headings) and Inter (text), from `@expo-google-fonts`, loaded by `useAppFonts` in the root layout while the splash screen stays up. If they fail to load, the system font stands in. Use `ThemedText` types, not inline font styles:

| Type | Face | Size / line |
|---|---|---|
| `title` | Literata 500 | 36 / 42 |
| `subtitle` | Literata 600 | 28 / 34 |
| `heading` | Literata 600 | 24 / 30 (listing title) |
| `cardTitle` | Literata 600 | 20 / 26 (listing card) |
| `default` | Inter 400 | 16 / 24 |
| `label` | Inter 600 | 16 / 22 (buttons) |
| `small`, `smallBold` | Inter 400 / 600 | 14 / 20 |
| `link`, `linkPrimary` | Inter 600, underlined | 14 / 30 |

## Components

- `Button`: a 52 pt pill. `primary` is ink on paper; `secondary` and `danger` are outlined.
- `Chip`: a pill; selected is ink with paper text.
- `Card`: white, 14 radius, a hairline border.
- `Field`: label above, white field, Inter.
- `FormScroll` (B45) for every form screen.

## Logo

Two swallows flying towards each other: our own mark (`assets/brand/swallows.svg`). Every icon in `assets/images` is rendered from it: the iOS icon (no transparency), the Android adaptive foreground, background and monochrome layers, the splash image, the favicon, and `logo-mark.png` / `logo-mark-light.png` for the welcome screen. Do not use third-party drawings of swallows as the logo.

## Welcome screen

A guest opening the app first sees `src/features/welcome`: the mark, the headline, three swipeable step cards (listing, request, video meeting), each with a photo on top, with dots, then "Browse listings" and "Sign in". Browsing hides it for the rest of that run of the app; a signed-in member never sees it.

The step photos are `assets/images/welcome-listing.jpg`, `welcome-request.jpg` and `welcome-meeting.jpg`: stored in the repository and bundled into the app (nothing is loaded from the internet), resized to 1200 px wide. Free stock photos licensed for commercial use without attribution. Replace a photo by overwriting its file.

## Teal (T67)

A light turquoise accent. White text on it fails contrast (2.4:1), so text on teal is always ink (`onAccent`, 7.1:1), and teal used as text on paper is the darker `accentText`. We call it `teal` in code and texts: the brand name of the shade is a trademark.

- `ListingCover`: where photos are not shown (guests, members without a profile photo, listings without photos) a card shows the swallows on `accentSoft` and a "📷 3" count instead of an empty space.
- `Tag`: a read-only pill with an emoji icon for listing facts and conditions (👤 age, 👶 children, 🐾 pets, 🚭 smoking, 📍 distance, ✨ match). Screen readers read only the label.
- Listing page: "About me" on `accentSoft`, "Looking for" on white, both with teal labels.
