# BOB-190 B7 (BOB-295): load and run slot on the Laptops card

Spec only; Luigi builds it. Source: `architecture/bob190/design-A.md` §5 and §9 (B7), ADR 0020, the card in
`packages/broker/public/app.js` (`laptopCard`) and `style.css` (`.card .meta`, `.card .cleanup`).
Criteria: AC1 shown for a supervisor that reports them and nothing for one that doesn't; AC2 works at phone width.

## What is shown

One new block, **`.load`**, on each laptop's card: a muted line for the machine's load, and a line for its run slot
(a line per holder when the slot is held).

```
mbp-1                                   supervisor up
2 of 4 slots busy · 0 queued · up 3d · reported 4s ago · supervisor 0.1.0-rc.61
load 0.21/core · 10 cores · macOS
run slot free
```
```
ubu1                                    supervisor up
1 of 4 slots busy · 0 queued · up 2d · reported 3s ago
load 0.84/core · 16 cores · Linux
run slot busy · 2 queued
  land bobnet for Toad@mbp-1 · 3m
```

The existing meta line says "N of M slots busy": those are the supervisor's worker slots. The new line says
**run slot** every time, so the two are never confused.

## Words

Source fields: snapshot `platform`, `cpus`, `load_per_core`, `slots { size, busy, queued, holders[{label, since}] }`.

- **Load line:** `load {load_per_core to 2 decimals}/core · {cpus} cores · {platform name}`.
  - Platform name: `darwin` → `macOS`, `linux` → `Linux`, anything else as sent.
  - One core: `1 core`.
- **Slot line**, by `slots`:
  - `busy` 0: `run slot free`. Add `· {queued} queued` only if `queued` > 0 (it can be, briefly).
  - `busy` > 0: `run slot busy`, then `· {queued} queued` if any.
  - `size` > 1 (not today): `run slots {busy} of {size} busy`, and the rest the same.
- **Holders:** under the slot line, one per holder: `{label} · {since}`, where `since` is the card's existing `ago`
  format (`3m`). The label is sent whole (`land bobnet for Toad@mbp-1`); the dashboard doesn't compose it.
- No tokens, no dollars, no colour for the load: it is a fact, not a state. Numbers use `font-variant-numeric: tabular-nums`.

## Where on the card

After the `.meta` line, before the outbox and cleanup lines (they are warnings and history; this is the laptop's
state now). Order on the card: top, meta, **load**, outbox, cleanup.

## The absent case (AC1)

- A supervisor that sends none of `platform`, `cpus`, `load_per_core`, `slots` (an older one): **no block, no
  placeholder, no "unknown", no dash**. The card is exactly today's.
- Reported in part: show only the line whose fields are all there. Load line needs `load_per_core` and `cpus` (without
  `platform`, drop the last part). Slot line needs `slots`. A half line is never shown.
- `slots.holders` empty or missing: no holder lines.

## A stale report

When `staleReport(l)` is true, the block stays but its text takes `--muted` throughout and the holders are dropped
(a holder 20 minutes old is not true). The meta's "reported … ago" and the badge already say it is old; add nothing.

## Phone (390px), tablet (1024px), desktop

- The block is `display: grid; gap: 2px; font-size: 13px; color: var(--muted)`, the same as `.cleanup`: it follows the
  card's width and needs no breakpoint. On a card at 280px it still fits: the longest load line
  (`load 12.00/core · 128 cores · Linux`) is about 36 characters.
- The load line is one `span` that may wrap at the dots: use `overflow-wrap: anywhere`, as `.cleanup` does.
- A holder line is indented 12px (as `.cleanup .fail`) and wraps; the label may be long (`land helix for Picard@ubu2`),
  and wrapping is right. Never truncated, never horizontal scroll.
- Tablet and desktop: the cards grid is already `auto-fill, minmax(280px, 1fr)`, so the block is the same, only wider.

## CSS to add

```css
/* BOB-190 B7: a laptop's load and run slot, after its meta line. */
.card .load { display: grid; gap: 2px; font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.card .load .holder { padding-left: 12px; }
```
Class names are Luigi's to adjust; the look is not.

## For the criteria

- AC1 test: one laptop's snapshot with the four fields shows `run slot free` and `load 0.21/core`; one without them has
  no `.load` element; one with `slots` only has the slot line and no load line; a stale one has no holder lines.
- AC2 evidence: screenshots of the Laptops page at 390 and 1440, with a holder showing, and the same laptop without the
  fields (card unchanged).
