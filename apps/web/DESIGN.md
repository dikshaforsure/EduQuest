---
name: EduQuest
description: Curriculum-aligned learning games and AI for CBSE and Tamil Nadu Board schools
colors:
  ground: "#f7f8f5"
  surface: "#ffffff"
  sunk: "#eef1ed"
  ink: "#16201b"
  ink-muted: "#4e5b54"
  seam: "#dde3df"
  seam-strong: "#7e8c84"
  rail: "#1d4537"
  rail-ink: "#b9d3c6"
  action: "#a3154e"
  action-hover: "#86103f"
  action-tint: "#fbeff4"
  turmeric: "#f2b430"
  turmeric-deep: "#b07a00"
  turmeric-ink: "#875400"
  turmeric-tint: "#fdf6e3"
  done: "#256b43"
  done-fill: "#2f7d4f"
  done-tint: "#eef6f0"
  late: "#b0281c"
  late-tint: "#fceeec"
typography:
  page-title:
    fontFamily: "Anek Tamil, Hind Madurai, Nirmala UI, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  section-title:
    fontFamily: "Anek Tamil, Hind Madurai, Nirmala UI, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Hind Madurai, Nirmala UI, Noto Sans Tamil, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Hind Madurai, Nirmala UI, Noto Sans Tamil, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.5
  meta:
    fontFamily: "Hind Madurai, Nirmala UI, Noto Sans Tamil, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: "4px"
  md: "6px"
  xl: "10px"
  2xl: "14px"
spacing:
  unit: "4px"
  tap: "44px"
  gutter-phone: "16px"
  gutter-desktop: "40px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.action}"
    rounded: "{rounded.md}"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "44px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "20px"
  nav-rail:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.rail-ink}"
    width: "248px"
  nav-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.rail}"
    rounded: "{rounded.md}"
    height: "44px"
---

# Design System: EduQuest

> Status: Kolam foundation built on 2026-12-16 (UI redesign Phase 2): tokens, primitives and the app shell. Pages are redesigned one at a time in Phase 3; until each is done it keeps its own layout but already uses the Kolam palette, through the remapped `slate`, `indigo`, `emerald`, `amber`, `rose` and `sky` classes.

## Overview

**Creative North Star: "Kolam"**

Every morning in Tamil Nadu someone sweeps the doorstep, sets out a grid of rice-flour dots and draws one unbroken line around them. EduQuest borrows that ritual's logic, not its ornament. The dots are the work set for you; the line is what you have done; the drawing is finished a little more each day. The world lends four things only: the threshold-green shell, the rice-flour ground, the kumkum and turmeric accents, and one signature move, the pulli dot grid used for progress. Everything else is a plain, well-made school app: standard controls, clear lists, one obvious next step.

Rejected: default indigo and slate, purple gradients, glassmorphism, emoji headings, identical card grids, cartoon mascots, and kolam patterns used as wallpaper.

**Key Characteristics:**
- A deep green rail (bottom bar for students on phones) that is always the same, so the page is always the work.
- Rice-flour white ground with white panels separated by hairline seams; shadows only on things that float.
- Kumkum magenta for every action and focus ring; turmeric for "needs you soon"; leaf green for done; brick red for late.
- Anek Tamil headings, set slightly wide; Hind Madurai body text; both cover Latin and Tamil.
- Progress drawn as pulli dots and a joining line, never as rings or confetti.

## Colors

A warm-neutral page between a deep green shell and two festival powders, used sparingly so they always mean something.

### Primary
- **Kumkum** (#a3154e): primary buttons, links, the active bottom-nav item, the focus ring. Hover **Kumkum Deep** (#86103f); tint (#fbeff4) for selected rows.
- **Focus on the rail**: kumkum is only 1.4:1 on Rail green, so the green regions (`.on-rail`: the sidebar, the phone top bar, the sign-in panel) switch the ring to turmeric (5.8:1). Dialogs and popovers opened from there set it back to kumkum.
- **Threshold Green** (#1d4537): the rail and phone top bar only. Text on it is white or **Rail Ink** (#b9d3c6).

### Secondary
- **Turmeric** (#f2b430): attention fills (unread badge, the kolam loop, "due soon" panels). Where turmeric must reach 3:1 as a dot or bar use **Turmeric Deep** (#b07a00); as text use **Turmeric Ink** (#875400).

### Neutral
- **Rice Flour** (#f7f8f5): the page. **Surface** (#ffffff): panels, inputs. **Sunk** (#eef1ed): tracks, wells, hover.
- **Ink** (#16201b) and **Ink Muted** (#4e5b54) for text. There is no lighter text colour: anything a person must read passes 4.5:1.
- **Seam** (#dde3df) divides panels; **Seam Strong** (#7e8c84) outlines controls (3.5:1).

### Status
- **Done** (#256b43, fill #2f7d4f, tint #eef6f0). **Late** (#b0281c, tint #fceeec).

### Named Rules
**The Powder Rule.** Kumkum means "do this", turmeric means "soon", green means "done", red means "late". No other use, and every one is paired with words.

**The No Grey Text Rule.** The old `slate-400` is remapped to 5.6:1. Nothing a student reads is lighter than Ink Muted.

## Typography

**Display: Anek Tamil** 600 and 700 at 112.5% width (static instances, self-hosted). **Body: Hind Madurai** 400 and 600. Both have Tamil and Latin; `unicode-range` loads only the scripts a page shows (about 67 KB of fonts for an English page). The `:lang(ta)` stack in `index.css` keeps the system Tamil fonts as fallbacks.

### Hierarchy
- **Page title** (Anek 700, 28px phone / 32px desktop, 112.5% width): one per page.
- **Section title** (Anek 600, 18px): panel and list headings.
- **Body** (Hind 400, 15px, 1.5): everything read.
- **Label** (Hind 600, 15px): field labels, buttons, nav.
- **Meta** (Hind 400, 13px): dates, counts, hints. 13px is the floor; Tamil is not legible smaller.

## Layout

- Phone (under 768px): 56px green top bar (brand, notifications, menu). Students get a 4-item bottom nav (64px, safe-area aware); other roles reach their links from the menu sheet. 16px gutters.
- Tablet and desktop (768px and up): a 248px sticky rail, content in a centred column up to 1024px with 40px gutters.
- Spacing on a 4px unit, mostly 8, 12, 16, 24 and 32. Tight inside a group, generous between groups.
- Every interactive element is at least 44px in both directions.

## Elevation & Depth

Flat. Panels sit on the page with a 1px seam. Only floating things get a shadow:
- `shadow-md` (0 4px 12px -4px rgb(22 32 27 / 0.14)): reserved.
- `shadow-lg` (0 12px 32px -8px rgb(22 32 27 / 0.2)): popovers (notifications).
- `shadow-xl` (0 20px 48px -12px rgb(22 32 27 / 0.28)): dialogs, over a 50% green-black backdrop.

## Shapes

6px on controls, 10px on panels, 14px on dialogs, 4px on badges. Never a coloured bar down one side of a rounded panel: use a full border, a tint or a leading dot.

## Components

- **Button** (`ui.tsx`): primary (kumkum fill), secondary (kumkum outline on white), danger (red fill), ghost (muted text, sunk hover). 44px tall, 15px semibold. `busy` shows a spinner and sets `aria-busy`. `ButtonLink` is a router link styled as a button, so a link is never wrapped around a button.
- **IconButton**: 44px square, icon only, `label` required (accessible name and tooltip), optional count badge in turmeric.
- **Input, Textarea, Select**: 44px, Seam Strong border, kumkum border plus focus ring when focused, red border when `aria-invalid`.
- **Field**: visible label above the control, hint and error below, both linked with `aria-describedby`.
- **Card**: white panel, 10px radius, seam border, no shadow.
- **Badge**: 4px radius, tinted, semibold 13px, five tones mapped to the status colours.
- **ErrorText** (`role="alert"`) and **Notice** (`role="status"`): icon plus words, never colour alone.
- **Empty**: three loose pulli dots, the reason, and an optional next action.
- **Loading** (`role="status"`, spinner plus words) and **Skeleton** (static under reduced motion).
- **Dialog**: native `<dialog>` with `showModal()`. Focus moves in and stays, Escape closes, focus returns to the opener, the backdrop does not close it.
- **useConfirm**: the one way to ask before a destructive action. `const [confirm, dialog] = useConfirm()`, then `if (await confirm({ title, body, confirmLabel }))`. A small dialog with a ghost Cancel (the default) and a red confirm button that names the action. Never `window.confirm` or `window.prompt`.
- **Segmented filter**: a `role="group"` of plain buttons with `aria-pressed`, inside a 1.5px Seam Strong frame; the pressed one is green (rail) with white text. Used for People roles and Feedback status.
- **Shell** (`Layout.tsx`): rail, phone top bar, student bottom nav, menu sheet, skip link. Sign out sits alone under a seam at the bottom of the account area.
- **Icons** (`icons.tsx`): authored 24px SVG, 1.8px round stroke. No emoji anywhere.
- **Signature: Kolam mark and pulli dots**: a 3 by 3 dot grid with one turmeric loop (the brand), and loose dots for empty states. Dots also count things: done of total on student home, right answers on the result, days active on the parent page, always beside the number in words and hidden from screen readers. `KolamFigure` is the larger drawn kolam on the sign-in and register panel. Nothing else decorates.

## Page patterns

Every page is built from the same few parts, so a student who learns one page has learnt them all.

- **Featured panel**: the one thing to do or know first gets `rounded-xl border-2 border-turmeric bg-turmeric-tint`. One per page at most: Next up (student home), the score (result), Practise next (progress), the plan summary (coach), the class gap (insights), questions to review (quality), the child's week (parent).
- **List**: `ul` with `divide-y divide-seam rounded-xl border border-seam bg-surface`, rows at 16px padding. Lists replace card grids everywhere.
- **Section**: an `h2` at 18px semibold above its list, linked with `aria-labelledby`.
- **Meta**: separate spans with a 16px gap. No middle dots or slashes between them.
- **Tables** (insights, quality, traces, dashboard, completions): a real `thead` with `scope="col"`, the row's name as `th scope="row"`, numbers right-aligned in tabular figures, wrapped in a focusable `role="region"` that scrolls sideways on phones. Abbreviated headers get a visible key under the table, not a tooltip.
- **States**: loading is a Skeleton of the right shape plus an sr-only status; an error is ErrorText plus a Retry button; empty is `Empty` with the reason and, where there is one, the next action.
- **Forms**: every control has a visible label (`Field`), placeholders only show a format. Forms run one column on phones, two on tablets and one row on wide screens, with the submit button last.
- **Heatmap** (insights): four bands (done fill, done tint, turmeric tint, late tint) with the percentage printed in every cell and a legend of the bands under the table.

## Motion

Short and decelerating (`--ease-out`, 150 to 200ms for state). The one authored moment is the kolam on the sign-in and register panel (`KolamFigure`): the dots are there from the start and the line draws once, border first and then the lattice, about 1.4s in all. Dialogs and popovers rise 6px and fade in. `prefers-reduced-motion` makes every animation and transition instant and drops animation delays, so the kolam simply appears drawn.

## Dark mode

Tokens are defined under `[data-theme="dark"]` in `index.css` (ground #0e1713, surface #16221d, kumkum lightened to #f08ab4 with dark text). Every page now uses the semantic tokens only (no raw `slate-*`, `indigo-*` and so on), so turning it on needs only a setting and a pass of screenshots; it is not switched on yet.

## Do's and Don'ts

### Do:
- **Do** use the semantic tokens (`bg-surface`, `text-ink-muted`, `bg-action`, `border-seam`) in new and redesigned code.
- **Do** keep every tap target at least 44px and every text colour at 4.5:1 or more.
- **Do** pair every status colour with words or an icon.
- **Do** keep the `:lang(ta)` font stack in `index.css`, and test every screen in Tamil, which runs longer.

### Don't:
- **Don't** put a link around a button; use `ButtonLink`.
- **Don't** use emoji or Unicode glyphs as icons.
- **Don't** add shadows to panels, or a coloured stripe down one side of a panel.
- **Don't** use kolam patterns as decoration. The dots carry progress or nothing.
