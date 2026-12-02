# UI themes

The demo ships four looks and lets the audience pick one. This page records why, what each look is, how it was verified, and how to add another.

## Review of the original UI

The original UI was a single dark theme: neon mint on near-black, monospace uppercase micro-labels. It was measured before anything changed (English, 1440×900, the showcase overview, its ten chapters and the six workspace views).

| Finding | Evidence |
| --- | --- |
| It looked unlike every Finnish state service | The stylesheets of 112.fi, intermin.fi, valtioneuvosto.fi and poliisi.fi all declare a white page with dark text (`body { background-color: #fff }`), and Suomi.fi uses `#f7f7f8`; every one has a navy brand colour and a yellow or orange signal colour (table below). The demo was the only dark, neon one, and a near-black UI washes out on a projector and prints badly in steering-group papers. |
| A third of the text was too small | 926 of 2,940 rendered text elements (31.5%) were under 11 px and 299 were under 9 px. Labels were 7–9 px monospace capitals. |
| Contrast failed where text was smallest | 133 elements (4.5%) were below WCAG AA (4.5:1), every one at 10 px or less. The worst was 1.56:1 (stage labels on the Business demo). axe-core reported 66 violations and could not evaluate about 6,000 more nodes because the page background was a gradient. |
| Colours could not be themed | 766 hard-coded colour literals (346 hex, 420 rgba) sat next to 1,139 uses of a 12-token palette, so 40% of colour declarations bypassed the palette. |
| One hue carried four meanings | Mint meant brand accent, success, "measured" and "AI". A second palette would have had to choose between them. |
| Native controls ignored the theme | No `color-scheme`, so checkboxes, scrollbars and select lists were drawn light on a dark page. |
| Chrome used a third of the screen | On the showcase overview the content started 340 px down a 900 px screen (header, language notice and chapter bar). Not changed here; see the follow-ups. |

Finnish public bodies must meet WCAG 2.1 AA (EN 301 549) for their digital services. A Ministry demo should not fail the bar it is meant to hold others to.

### What Finnish government services look like

Measured from the public stylesheets of each site and from the Suomi.fi design tokens (`vrk-kpa/suomifi-design-tokens`). The sites sit behind bot protection, so the values come from the CSS rather than screenshots. Navy and blue are the brand colours each stylesheet declares (`--primary` on intermin.fi, valtioneuvosto.fi and poliisi.fi) or uses most; the signal colour is the most-used yellow, orange or red.

| Source | Primary navy | Interactive blue | Signal | Typeface |
| --- | --- | --- | --- | --- |
| 112.fi (Emergency Response Centre Agency) | `#173860` | `#0058e6` | `#f9d954` yellow | PT Sans |
| intermin.fi (Ministry of the Interior) | `#142d55` | `#3b5fc1` | `#ffc107` | Myriad Pro Semi Condensed, Lato |
| valtioneuvosto.fi (Government) | `#002f6c` | `#365abd` | `#ffc107` | Myriad Pro Condensed |
| poliisi.fi (Police) | `#06377b` | `#00baf1` | `#d70700` red | Roboto Condensed |
| Suomi.fi design tokens | `#00357a` | `#2a6ebb` | `#e86717` | n/a |

`#002f6c` is the blue of the Finnish flag.

## The four looks

| Id | Name | Scheme | Mood | Key colours | Best for |
| --- | --- | --- | --- | --- | --- |
| `aurora` | Aurora (Revontuli) | dark | The original: northern-lights teal on night black. Default. | page `#061317`, accent `#67e3be` | dim wall displays |
| `suomi` | Suomi | light | The Finnish government look: state blue on white, header in flag blue with the 112 signal yellow. | page `#eef3f9`, cards `#ffffff`, accent `#0b57d0`, header `#002f6c` + `#f9d954` | projectors, bright rooms, print |
| `kesa` | Summer (Kesä) | light | Birch cream, spruce green, cloudberry. Warm and calm. | page `#f4eee0`, accent `#17603f`, header `#1d3a2d` + `#f4b860` | long workshops |
| `kaamos` | Polar night (Kaamos) | dark | Midnight blue, ice blue, candle amber. | page `#0a1224`, accent `#8ab4ff` | dark rooms |

Suomi and Summer also set labels in a humanist sans instead of monospace capitals: PT Sans, the face 112.fi uses, self-hosted under the SIL Open Font License. Polar night keeps Inter and its monospace labels. All three new looks raise the smallest label size to 11 px. Aurora keeps its dense look on purpose.

## Choosing a look

- Colour chips next to **Interface language** in the header (a radio group; the current name is shown beside "Theme").
- **Choose a look** at the bottom of the Ministry showcase overview: four cards with a miniature of the UI drawn in each theme's own colours, a palette strip and a one-line reason.
- `?theme=suomi` opens a link in a given look and remembers it.
- The choice is stored in `localStorage` (`northstar112.ui-theme`) and applied before first paint by a small script in `index.html`, so a reload never flashes the default.
- Names and descriptions are in Finnish, Swedish, English and Polish.

## How it works

- `src/client/themes.css` defines one block per theme. Aurora also matches `:root`, so it is the fallback for a missing or unknown theme. The active theme is `data-theme` on `<html>`.
- Components use tokens only. The token contract is listed at the top of `themes.css`: surfaces, five text tiers, six status hues (each with `-hi` and `-pale` variants), `--accent`, translucent overlays, header colours, fleet-map unit colours and type settings.
- `--control-line` is the border of an input, search box or segmented control. Unlike the decorative `--line` it is held to 3:1 against the surface it sits on (WCAG 1.4.11), in every theme.
- `--chrome-ok`, `--chrome-live`, `--chrome-warn` and `--chrome-bad` are the state hues for the dark header and status bar of the operator workstation. The light themes redeclare `--amber` and `--red` for white surfaces, which fail on the dark-blue bar, so anything drawn on chrome uses these four instead.
- `--accent` is brand and interaction (buttons, active tabs, focus). The status hues keep their meaning: mint is positive/AI/measured, amber is modelled/caution, blue is published, violet is target. In Suomi the accent is blue while "measured" stays green.
- Translucent tints are `color-mix()` of a token, so a hue wash adapts to every theme. `--fill-1..3`, `--overlay` and `--shade` flip between white-on-dark and navy-on-light.
- Light themes use a dark, branded header. The `.topbar` block in `themes.css` re-declares the tokens the bar reads, so nothing inside the bar needs its own rule.
- `--fs-floor` is the smallest label size a theme allows. Every sub-11 px font size is written `max(Npx, var(--fs-floor, 0px))`, and `--font-mono` / `--font-mono-ui` let a theme swap the label face.
- The page glow is a fixed pseudo-element, not a body gradient, so contrast checkers can resolve the real background colour.
- `src/client/theme.tsx` holds the registry, the provider and `useTheme`; `ThemePicker.tsx` holds the header chips and the gallery.

## Verification

Run on the final code, English, 1440×900, 17 screens (showcase overview, ten chapters, six workspace views):

| Theme | Text elements checked | Below WCAG AA | Under 11 px |
| --- | --- | --- | --- |
| Original UI | 2,940 | 133 (4.5%) | 926 (31.5%) |
| Aurora (now) | 2,979 | 0 | 934 (31.4%, by design) |
| Suomi | 2,971 | 0 | 0 |
| Summer | 2,971 | 0 | 0 |
| Polar night | 2,980 | 0 | 0 |

- The audit reads each element's real colour from the DOM and its real background from a screenshot taken with all text hidden, so gradients, overlays and tints are measured as drawn. Large text is held to 3:1, everything else to 4.5:1.
- axe-core `color-contrast`: 0 violations in all four themes on 21 screens (the original had 66).
- Aurora renders within 0.4% of the original's pixels on every screen. The differences are the new header controls plus the contrast fixes (dimmer text raised to AA, the Business demo stage strip, dark native controls).
- `src/client/themes.test.ts` fails if a theme lacks a token, if any text or hue token falls below 4.5:1 on any surface or on a 12% wash of any hue, if `--control-line` falls below 3:1 on any surface, if the header scope or the `--chrome-*` hues are unreadable on the header colour, or if a component stylesheet contains a colour literal. `theme.test.tsx` and `App.test.tsx` cover the provider, persistence, `?theme=`, blocked storage and Finnish names.

## Add a theme

1. Copy a block in `src/client/themes.css`, give it a new `data-theme` id and change the values. Light themes also copy the `.topbar` block.
2. Add the theme to `themes` in `src/client/theme.tsx` and its name and description to `src/client/messages.ts` (Finnish, Swedish) and to the matching file in `src/client/messages-pl/` (Polish); `i18n.test.ts` fails on a key without its Polish text.
3. Add its native name to `nativeNames` in `ThemePicker.tsx`.
4. Run `npx vitest run src/client/themes.test.ts`. It names every token or pair that fails.

## Known limits and follow-ups

- The default stays Aurora. An automatic choice from `prefers-color-scheme` is deliberately not applied, so a presenter always sees what was rehearsed.
- The optional Azure Maps basemap is always the light "road" style; the offline fleet map follows the theme.
- PT Sans (four woff2 files, about 150 KB, cached) is fetched with the showcase overview under every theme, because the Suomi and Summer previews in the gallery are drawn in their own face. With the gallery hidden, Aurora fetches no fonts, and no other screen uses PT Sans under Aurora or Polar night.
- There is no print stylesheet and no forced-colours or high-contrast theme; the token contract makes one a single new block.
- The header, language notice and chapter bar still use about a third of a 900 px screen. Merging the notice into the header would give the content back.
- Aurora's labels are still 7–10 px; setting its `--fs-floor` to 11px applies the same legibility fix there.
- Translations of the theme names and descriptions are demo terminology and need review by a native speaker like the rest of the interface text.
