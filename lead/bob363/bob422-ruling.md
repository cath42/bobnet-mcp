# BOB-422: the week's line showed 15% while Claude said 23%

**Cause** (2026-12-25): mbp-1 runs rc.71, which doesn't send `weekly` (it is in the snapshot from rc.72 on). Its supervisor last started
at 00:38 CST, before rc.72 was committed (00:52). So the dashboard had only ubu1's reading, hours old, as ubu1 was idle. Inferred, not seen:
that ubu1's reading was the 15%, and that both laptops use one account (mbp-1's own log had 15% from 13:23 to 15:10 CST, the same reset).

**Fix:** rc.73 on mbp-1 (poe), and an old reading no longer shown as if it were now (Daisy records it, Luigi builds it).

## Daisy's answer (consult c_7b599014, advisory until it is in design/BOB-359/spec.md, which she writes herself)

1. Old: now − read_at over 30 min. It flips on an open page, not only when data comes.
2. When old, the first that fits:
   - used 1 or more: "Used up", unchanged, the age in the small print.
   - used over gone (now), and 12 h or more into the week: "Running hot"; "at least ‹65›% used, read ‹9 h› ago: runs out before the reset". No time
     it runs out. Warn tone, amber past the mark. `data-state="hot"` and data-old.
   - else: "At least ‹15›% used"; "read ‹9 h› ago, it may be higher now". No tone, no forecast, no "Too early". `data-state="old"`.
   - In the last two: the percent rounded down, no .wk-age, no "‹n›% used" under the bar.
   - The bar: solid to the figure, its right end square, then a fade before the mark: left = used, width min(24px, 100% − used),
     linear-gradient(90deg, <fill>, transparent), opacity .5. Fill, old: --on-band on the band, --brand on Usage's card; old and hot:
     --wk-past, --you-fill. The same at every width and in both themes.
3. Only when old or with no reading, and a connected laptop with running agents has `weekly` undefined (not null): ". ‹mini› doesn’t send it yet:
   older release" ("‹a› and ‹b› don’t send it yet: older release"). With no reading it stands in place of "it comes with the next run on a laptop".
4. "‹n›% of the week gone" stays: it goes by the clock.

"Running hot" needs the check against now: 20% on day 1 is hot, the same 20% on day 5 isn't.
