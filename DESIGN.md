---
name: Lyon Data
description: The city's data as a station departure board on a Fête des Lumières night, hung above a Vieux-Lyon platform.
colors:
  board-night: "#1b1730"
  board-flap: "#2a2447"
  board-rule: "#3a3360"
  board-head: "#a59cc8"
  board-ink: "#ffffff"
  board-dim: "#cfc8e6"
  lumignon: "#ffb347"
  board-ok: "#8fe0a0"
  board-late: "#ff8a5c"
  platform: "#f6ece6"
  surface: "#fffaf6"
  surface-sunk: "#efe0d6"
  border: "#e3cfc2"
  grid: "#ead9cd"
  axis: "#c9ad9c"
  ink: "#2a1f2d"
  ink-2: "#5a4a55"
  ink-muted: "#6e5c66"
  link: "#9c3f24"
  series-1: "#b4502c"
  series-2: "#0e84a3"
  series-3: "#c99a2e"
  good: "#2f8f4e"
  warning: "#e0a800"
  serious: "#e06a2c"
  critical: "#b3261e"
  good-text: "#1f7a43"
  warning-text: "#8a6400"
  serious-text: "#a4401d"
  critical-text: "#a8221a"
  neutral-state: "#9a8790"
typography:
  display:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "clamp(2.2rem, 5vw, 3.4rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.01em"
  board-figure:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.85rem"
    fontWeight: 600
    lineHeight: 1.15
    fontFeature: "tnum"
  board-row:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 500
    letterSpacing: "0.01em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.02em"
  title:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 700
    letterSpacing: "0.04em"
  figure-xl:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "clamp(2.6rem, 6vw, 3.6rem)"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  figure-l:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.9rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  figure-m:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  figure-s:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    fontFeature: "tnum"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 700
    letterSpacing: "0.08em"
  state:
    fontFamily: "Barlow Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    letterSpacing: "0.08em"
  mono:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.86em"
    fontWeight: 400
rounded:
  flap: "2px"
  sm: "3px"
  md: "4px"
spacing:
  gutter: "clamp(16px, 4vw, 40px)"
  max-width: "1280px"
  stack: "40px"
  column-gap: "48px"
  section-inner: "24px"
  board-row: "10px"
components:
  board-flap-cell:
    backgroundColor: "{colors.board-flap}"
    textColor: "{colors.lumignon}"
    typography: "{typography.board-figure}"
    rounded: "{rounded.flap}"
    padding: "1px 3px 0"
  board-state-ok:
    textColor: "{colors.board-ok}"
    typography: "{typography.state}"
  board-state-late:
    textColor: "{colors.board-late}"
    typography: "{typography.state}"
  board-state-off:
    textColor: "{colors.board-head}"
    typography: "{typography.state}"
  nav-link:
    textColor: "{colors.board-dim}"
    padding: "18px 11px 16px"
  nav-link-active:
    textColor: "{colors.lumignon}"
  page-band:
    backgroundColor: "{colors.board-night}"
    textColor: "{colors.board-ink}"
    typography: "{typography.display}"
    padding: "36px clamp(16px, 4vw, 40px) 32px"
  segmented-option:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "5px 14px"
  segmented-option-active:
    backgroundColor: "{colors.board-night}"
    textColor: "{colors.lumignon}"
  line-badge:
    backgroundColor: "{colors.surface-sunk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "1.55rem"
    padding: "0 6px"
  empty-state-word:
    textColor: "{colors.ink-muted}"
    typography: "{typography.state}"
---

# Design System: Lyon Data

## Overview

**Creative North Star: "Tableau des départs"**

The site is a station departure board for the city's data, read on the night of the Fête des Lumières. Every datum is a row with its reading time, its value and its state, set on a dark indigo board that hangs at the top of every route; its figures glow in lumignon amber, the colour of the candles Lyon sets in its windows on 8 December. Below it lies a platform in the rose of the Vieux-Lyon Renaissance façades, with terracotta and ochre, where the map, the charts and the long tables sit. The board is the live, timestamped element; the platform is where you read further. The split is the whole system: one night band, one stone ground, never a third material. Every page closes on the city itself: the Fourvière hill and the Vieux-Lyon roofs in silhouette, a few windows lit.

Density is high and calm. Tables run to a hundred rows, but they speak the board's grammar everywhere: condensed capital column heads, ruled rows, tabular figures, times right-aligned. Liveness is shown by motion that only happens when the data really moves: characters on the board flip when a value changes, and the station clock ticks. The world refuses the SaaS card grid (white rounded boxes of identical KPI tiles) and the dark neon operations centre. Its Lyon identity is authored: the lumignon emblem and the skyline are drawn for this site, never borrowed from the city's official marks.

The site is light-only by decision. The board already supplies the dark element; the platform stays light for desk and daylight use. There is no dark theme to maintain.

**Key Characteristics:**
- A night band (header + page title + board) opens every route, continuous with the navigation bar; the same night closes it in the footer.
- Lumignon amber is reserved for times and values on the board, the clock, the active place, and the lit candles of the emblem and skyline.
- State is always a word in condensed capitals, coloured, never colour alone.
- The platform has no boxes: containment comes from rules, not cards.
- Barlow for prose and UI, Barlow Condensed for everything the board would print.
- Official TCL line colours are reproduced exactly.
- Every Lyon motif is an authored drawing; the City of Lyon logo, its coat of arms as a mark, and the ONLYLYON brand are never used.

## Colors

Two materials, each with its own small palette: a Lumières-night board with amber figures, and a Vieux-Lyon rose platform with night ink and terracotta.

### Primary
- **Lumières Night** (board-night; CSS `--board`): the board's ground, a violet-black indigo. Site header, page band, footer, the active segment of a range filter, and small board pieces set on the platform (architecture flow stages). The platform's ink (ink) is a warmer night tone of the same family, so the two materials still read as one.
- **Lumignon Amber** (lumignon; CSS `--lumignon`): times and values on the board, the clock's hours and minutes, the active navigation item and its 3px underline, link hover and focus on the board, text selection, the flame of the brand mark and the lit windows of the skyline. It never appears on the light platform as a text colour.

### Secondary
- **Flap Indigo** (board-flap): the background of each split-flap character cell, the brand mark tile, and the Vieux-Lyon houses of the skyline.
- **Row Rule** (board-rule): 1px rules between board rows and under the header; the resting underline of board links and nav hover; the unlit windows of the skyline.
- **Column-Head Lavender** (board-head): column heads on the board, footer source lines, and the "off" state (EN ATTENTE, NON CONFIGURÉ).
- **Board White / Board Dim** (board-ink, board-dim): row labels and titles in white; units, details, ledes and inactive navigation in dim lavender-white.
- **Board Green / Board Vermilion** (board-ok, board-late): the two state colours on the board. Green says the row is fresh or fine; vermilion says late, disrupted or failing. These are lighter than their platform counterparts so they hold contrast on the night ground.

### Tertiary
- **Terracotta, Rhône, Ocre** (series-1, series-2, series-3): chart series in a fixed order, never recycled to mean something else, validated for colour-vision deficiency on the façade rose. Ocre falls below 3:1 against the platform, so it never carries meaning alone: every chart with it has a legend and a "Voir les données" table. A single-series chart uses terracotta and gets no legend; terracotta at 12% alpha (rgba(180, 80, 44, 0.12), the series-1-wash variable) is the area wash under a line.
- **Platform states** (good, warning, serious, critical, each with a darker -text variant for words): status dots and state words on the light platform. The dot uses the base value; any coloured text uses the -text variant for contrast. Neutral-state, a dusty mauve, is drawn as an outlined ring (1.5px), not a fill.
- **TCL line colours** (not tokens: data): each line badge takes the official colour published for that line, unaltered, with white or night-ink text chosen by luminance.

### Neutral
- **Façade Rose** (platform): the page ground below the band, and the evening sky behind the footer skyline.
- **Warm White** (surface): only for floating or interactive things that must lift off the platform: chart tooltips, Leaflet popups, map chips, selects, the hovered segment.
- **Sunk Rose** (surface-sunk): the track of the segmented control, skeleton placeholders, the empty map frame, hovered catalogue rows, line badges without a colour.
- **Border** (border): 1px outlines of controls and the map frame.
- **Grid** (grid): chart gridlines and the rules between table and list rows on the platform.
- **Axis** (axis): chart baselines, the rule under a block title, the left rule of a stat column, the scrollbar thumb.
- **Night Ink, Ink 2, Ink Muted** (ink, ink-2, ink-muted): headings and figures; secondary prose and ledes; captions, column heads and empty-state words.
- **Terracotta Link** (link): inline links on the platform and the global focus ring.

### Named Rules
**The Lumignon Is for Readings Rule.** Lumignon amber marks a reading (a time or a value), the place you are, or a lit candle (the brand flame, the skyline's windows). It is never a background on the platform, never body text, never a generic accent.

**The Word Beside the Colour Rule.** Every state carries its label: À JOUR, EN RETARD, PERTURBÉ, TESTS KO, EN ATTENTE. A dot or a coloured figure without a word is not a state.

**The Published Colours Rule.** TCL line colours are a brand commitment: reproduce the hex the network publishes, never harmonise, tint or substitute them.

## Typography

**Display / Board Font:** Barlow Condensed (500, 600, 700), falling back to Barlow then system-ui
**Body Font:** Barlow (400, 500, 600), falling back to system-ui
**Mono Font:** IBM Plex Mono (400, 500), falling back to ui-monospace

**Character:** Barlow Condensed is the board's printed lettering: tall, narrow, legible at a distance, natural in capitals. Barlow is its humanist sibling for prose and controls. All figures site-wide are tabular (body sets `font-variant-numeric: tabular-nums`).

### Hierarchy
- **Display** (Condensed 700, clamp(2.2rem, 5vw, 3.4rem), line-height 1, uppercase): the page title in white on the band. One per route.
- **Board figure** (Condensed 600, 1.85rem, line-height 1.15): characters inside flap cells, in lumignon amber with a soft glow. 1.5rem below 720px.
- **Board row** (Condensed, 1.5rem; 500 for labels in white, 600 for reading times in amber): the row label and the reading time. 1.15rem below 720px.
- **Headline** (Condensed 700, 1.6rem, line-height 1.1, uppercase, 0.02em): platform section titles, sitting on a 2px ink rule.
- **Title** (Condensed 700, 1.15rem, uppercase, 0.04em): block titles on the platform, on a 1px axis rule.
- **Figures** (Barlow 600, tabular): a four-step scale declared as tokens: figure-xl clamp(2.6rem, 6vw, 3.6rem), figure-l 1.9rem, figure-m 1.35rem, figure-s 1rem. Stat columns use figure-m and figure-l (hero).
- **Body** (Barlow 400, 16px, line-height 1.5): prose and ledes; ledes cap at 68 to 75ch.
- **Label / column head** (Condensed 700, 0.8rem, uppercase, 0.08em, ink-muted): every table head on the platform. On the board: Condensed 600, 0.78rem, 0.12em, column-head lavender.
- **State** (Condensed 700, 1rem, uppercase, 0.08em): state words on the board (0.85rem below 720px) and empty-state words on the platform (0.95rem).
- **Mono** (Plex Mono 400, 0.86em): code, dbt model and table names, dataset identifiers. Nothing else.

### Named Rules
**The Printed-on-the-Board Rule.** Anything the board would print (page titles, section titles, column heads, state words, the brand, the clock) is Barlow Condensed, mostly in capitals. Prose, navigation and controls stay in Barlow.

**The Mono Means Machine Rule.** IBM Plex Mono appears only for identifiers a machine would read: code, table and model names. Never for figures, which are already tabular in Barlow.

**The Four Figures Rule.** Platform figures take one of the four figure tokens; no in-between sizes.

## Layout

A single centred column, max width 1280px, with a fluid gutter of clamp(16px, 4vw, 40px) on both the band and the platform, so the board and the platform content align on the same edges.

Every route opens with the night band: the sticky 60px header (brand left, navigation centre, clock right), then the page band (title, optional lede, then the route's own board), padded 36px top, 32px bottom. A second band (a board rendered by a client component) joins the first without doubled padding. Below, the platform body is a grid with 40px between stacked blocks, top padding 36px and bottom 72px. Sections stack a headline over 24px internal gap. Multi-column grids use auto-fit columns with a configurable minimum (320px default; 400px for paired blocks) and 40px rows by 48px columns. The live page sets the map at roughly two thirds and the disruptions list at one third.

Every route closes the same way: the footer is pushed to the bottom of the viewport, and opens with the full-width skyline (1000:160, at most 170px tall) standing on the platform's rose, then the night footer band with the project line and sources, padded 28px top and 36px bottom.

Time runs left to right on every chart with "now" on the right edge, and every timestamp in a table is right-aligned in its own column.

Responsive behaviour:
- **1020px and below:** the map/side-list pair stacks to one column.
- **860px and below:** the header becomes two rows, brand and clock on top, navigation underneath and allowed to wrap so every section stays visible (no hidden menu).
- **760px and below:** map legends stack under the map; maps shorten to 340px (460px for tall maps).
- **720px and below:** each board row becomes a small two-line card on the board: reading time, label and state on the first line, flap value full-width under it, detail last; column heads are hidden; type steps down (row 1.15rem, flaps 1.5rem, state 0.85rem).
- Wide platform tables scroll horizontally inside their block; grid children carry `min-width: 0` so nothing pushes the page wider than the screen. The skyline is cropped from the sides (`xMidYMax slice`) rather than shrunk on narrow screens.

## Elevation & Depth

The system is flat. Depth comes from the material split (night band above, rose platform below) and from rules, not shadows. Two kinds of soft light are allowed because they are light, not elevation: the amber glow around flap figures, and the lit windows of the skyline. The only drop shadows sit on things that genuinely float: chart tooltips above the plot, and metro train markers above the map. Small inset rings serve as hairlines, not elevation: a 1px night-ink-12% ring keeps very pale TCL line colours visible, and a 1.5px ring draws the neutral state dot.

The skyline is depth by silhouette: three flat planes, the hill (#221d3b) furthest, the basilica and metal tower (#2f2950) on it, the Vieux-Lyon houses in flap indigo in front, all against the rose sky.

### Shadow Vocabulary
- **Lumignon glow** (`text-shadow: 0 0 14px rgba(255, 179, 71, 0.35)`): split-flap figures only.
- **Tooltip float** (`box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12)`): chart tooltips only.
- **Map marker** (`box-shadow: 0 1px 4px rgb(0 0 0 / 0.35)` with a 2px white rim): metro train markers on the live map.

### Named Rules
**The No-Boxes Platform Rule.** Content on the platform sits directly on the ground. A block is a condensed-caps title on a rule, then its content; a section is a headline on a 2px ink rule; table and list rows are separated by 1px grid rules; stat columns are separated by 1px axis rules on the left. White bordered cards, panels and hover-lifted tiles are not part of this world. Controls (segmented filters, selects, map chips) and the map frame may carry a 1px outline because they are instruments, not containers.

## Shapes

Corners are barely softened: 4px for controls and board pieces, 3px for small elements (line badges, the inner segment of a filter, the brand mark, skeletons, the map frame), 2px for flap cells. Horizontal bars are square on their baseline and rounded 4px at the data end only. Circles are reserved for status dots, live pulses and map markers. The map's layer chips are the one pill shape (fully rounded), a Leaflet-adjacent control rather than a pattern to repeat.

The recurring geometry is the rule: 1px row rules, a 2px ink rule under section headlines, a 3px amber underline under the active navigation item, and the horizontal fold line printed across every flap cell. The one irregular silhouette is the skyline's roofline: pitched, hipped and flat roofs over narrow houses, the basilica's four octagonal towers and the tower's thin mast.

## Components

### Board (signature)
The departure board is a real table on the band, with columns **Relevé | Donnée | Valeur | Détail | État** (the time column can be omitted on boards without a reading time, and the value head renamed).
- **Reading time:** amber, Condensed 600, left column 5.5rem wide; a missing time prints `––:––`.
- **Label:** white Condensed 500; when linked, a 2px row-rule underline that turns amber on hover.
- **Value:** split-flap cells (below), followed by a unit in dim lavender.
- **Detail:** Barlow, 0.95rem, dim lavender.
- **State:** right-aligned word in condensed capitals: green for `ok`, vermilion for `late`, column-head lavender for `off`.
- **Rules:** 1px board-rule between rows, none under the last.

### Split-flap value
Each character of a board value is its own cell: flap-indigo background, amber figure with the lumignon glow, 2px corners, 2px between characters and 8px between words, with a dark 1px fold across the middle. When the value changes, only the changed characters flip: `rotateX(90deg)` to `0` with brightness rising from 0.6, 0.42s on `cubic-bezier(0.16, 1, 0.3, 1)`, each cell delayed 35ms by its index so the flip runs left to right. Screen readers get the whole value once (`role="img"` with the value as its label). Unchanged characters never move.

### State vocabulary
States are short French words in condensed capitals, three tones:
- **ok:** À JOUR, TESTS OK, TOUS VERTS, TRAFIC NORMAL, NORMAL, PONCTUEL, CATALOGUÉ, COLLECTE.
- **late:** EN RETARD, RETARDS, PERTURBÉ, DÉGRADÉ, ÉCHECS, TESTS KO, ÉLEVÉ, or a count ("3 en échec").
- **off:** EN ATTENTE, NON CONFIGURÉ; on the platform, INDISPONIBLE for an unreachable database.
Pick the word that names the fact; add a new word rather than reusing a tone without one.

### Navigation and clock
- **Header:** sticky, Lumières night, 60px, 1px row rule underneath, above the map layers. Below 940px the navigation wraps onto a second line and the header scrolls away with the page instead of covering a quarter of a phone screen.
- **Links:** Barlow 500 0.95rem in dim lavender; hover goes white with a 3px row-rule underline; the current page is amber with a 3px amber underline. Focus is a 2px amber outline inset.
- **Brand:** "LYON DATA" in Condensed 700 capitals beside a 30px flap-indigo tile holding the lumignon: an amber flame standing in a white glass drawn as a 1.5px outline.
- **Station clock:** Lyon time, Condensed 700, hours and minutes amber at 1.75rem, seconds dim at 0.95rem; it ticks every second and the colon blinks on a 2s step. Nothing renders before mount (`--:--`).

### Page band
Title in white display capitals, optional lede in dim lavender (strong in white, links in amber), then the route's board 28px below. Every route has one: Live, TCL network, Santé sources, Catalogue datasets, Analyses and Historique key readings.

### Skyline and footer (signature)
An authored inline SVG (viewBox 1000×160, decorative, `aria-hidden`) that closes every page: the Fourvière hill, the basilica with its nave and four towers, the metal tower with its mast, then twenty-four narrow Vieux-Lyon houses in flap indigo. Each house has a grid of 4×7 windows: most unlit in row-rule at 70% opacity, a fixed few lit in lumignon amber (positions are hard-coded, so server and client render the same). It stands on the rose platform as a silhouette against the evening, directly above the night footer band, where the project line is set in white condensed capitals, prose in dim lavender, sources in column-head lavender, and links turn amber on hover.

### Platform block (Card)
- **Head:** condensed-caps title on a 1px axis rule, optional subtitle in ink-2 under it, optional aside right-aligned in ink-muted.
- **Body:** content directly on the platform. No background, border or radius.
- **Empty / waiting:** an `off` state word (EN ATTENTE by default) in condensed capitals, then one plain sentence. Never hidden, never boxed. Loading uses a sunk-rose skeleton pulsing at 1.6s.

### Stat columns
Readings laid out as ruled columns like a board's: each column has a 1px axis rule on its left, a condensed-caps label, a figure-m value (figure-l for the hero), then a detail line. Status inside a column is a 9px dot plus its word.

### Segmented range filter
A condensed-caps label, then a sunk-rose track (4px radius, 1px border, 3px inset) of links. Options are ink-2 Barlow 500, turning warm-white surface on hover; the active option is Lumières night with amber text, a small piece of the board on the platform.

### Line badge
A 1.55rem-tall chip at least 2.4rem wide, 3px corners, Condensed 700 0.95rem, filled with the line's official TCL colour and white or night-ink text by luminance; sunk rose when the colour is unknown.

### Tables and lists on the platform
Condensed-caps column heads in ink-muted on a 1px axis rule, rows separated by 1px grid rules, last row unruled, numbers and times right-aligned. Every chart offers a "Voir les données" table beneath it. Expandable lists (the Catalogue datasets) follow the same grammar unboxed: each row a disclosure with a drawn chevron that turns on opening, a mono identifier, a condensed-caps sunk-rose tag, and a sunk-rose wash on hover.

### Charts
Hand-built SVG. Gridlines in grid, baseline in axis, ticks 11px ink-muted tabular. Lines 2px with round joins; dots ringed in surface. Horizontal bars 16px high with 2px gaps between stacked segments. Legends only from two series up; series colours in fixed order.

### Map
Leaflet in a 1px bordered, 3px-cornered frame, popups on warm white. The base tiles are warmed toward the stone of the platform (`filter: grayscale(1) sepia(0.28) hue-rotate(-12deg) contrast(0.78) brightness(1.08)`, 85% opacity) so data sits in front. Layer chips are warm-white pills turning night ink with rose text when pressed. Markers are ringed in surface; metro trains are round line-coloured badges with a white rim.

### Weather pictograms
Drawn inline SVG at a 1.6px stroke (sun, part-cloud, cloud, fog, showers, rain, snow, storm), inheriting the text colour. They replace the emoji stored in the source data.

## Do's and Don'ts

### Do:
- **Do** open every route with the night band and a board of that route's own readings, and close it with the skyline over the night footer.
- **Do** give every board row a reading time, a value and a state word.
- **Do** set board values in split-flap cells with the lumignon glow, and flip only the characters that changed (0.42s, 35ms stagger per character).
- **Do** keep the board's grammar in platform tables and lists: condensed-caps heads, ruled rows, tabular figures, right-aligned times.
- **Do** put the time axis left to right with "now" on the right edge of every chart.
- **Do** use series colours in their fixed order (terracotta, Rhône, ocre) and pair each with a legend once there are two or more; ocre always has a legend and a data table beside it.
- **Do** reproduce official TCL line colours exactly on maps and badges.
- **Do** draw every Lyon motif for this site (lumignon, Fourvière, Vieux-Lyon roofs).
- **Do** honour reduced motion: every animation and transition is switched off globally, so flaps change instantly and the colon stops blinking.

### Don't:
- **Don't** put platform content in white bordered cards, panels or hover-lifted tiles.
- **Don't** animate anything except a real data change (flaps), the clock, the live pulse, and loading skeletons.
- **Don't** use lumignon amber on the light platform as text or ground, or for anything that is not a reading, the current place or a lit candle.
- **Don't** show a state as colour alone.
- **Don't** add a dark theme; the site is light-only, and the board is its dark element.
- **Don't** use the City of Lyon logo, its coat of arms as a mark, or the ONLYLYON brand.
- **Don't** use IBM Plex Mono for figures or prose.
- **Don't** introduce figure sizes outside the four figure tokens.
