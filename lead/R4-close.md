# R4 "Runs without you": complete and approved (2026-12-25)

All 9 features are Done. Casper, in Mario's session, 2026-12-25: "Looks good, R4 approved, I'll start using it and come back if I
find anything i don't like or want to change but close it for now".

## What it delivered
1. **The team pauses before the usage limit.** You set a percentage (you asked for 97% of the week); work holds there and starts
   again after the reset (BOB-321).
2. **Work resumes by itself at night** after a 5-hour limit. A weekly or monthly limit comes to you once (BOB-188).
3. **Lands no longer fail because the Mac is busy.** They run on ubu1; when it is off, the Mac takes over and says why (BOB-190).
   You saw that this morning.
4. **poe changes a laptop's settings without your hands,** with a backup and an automatic undo. Security keys still need you
   (BOB-158).
5. **You aren't asked twice.** Once you have ruled on something that needed your click, your words are on the item (BOB-253).
6. **From the Roadmap you can open a feature** and read what it is, its plan and each task (BOB-340).
7. **The Library** has BobNet's own design documents (BOB-239), draws helix's large data model and says so when it can't
   (BOB-341), and has a tab per view of it (BOB-344).

## Not fully seen
- The night resume was tested with a faked clock; no real overnight limit has confirmed it yet.
- Not checked today: whether the 97% is set on each laptop.
- One land failed on ubu1 this morning on a test that waited too short a time. Cause found and fixed the same hour (4b316e1).

## Next: the scope, asked on the board (Casper's words above name R4 only)
**R10 "One look, at a glance"** (R4.1): a professional dashboard whose Overview shows usage, progress and questions at a glance.
- BOB-359, the Overview: Done and live. It was started before R4 closed, on Casper's word of 2026-12-24.
- **BOB-363, one professional look across the whole dashboard: what is left.** The prototype is approved (Q-41). It also takes the
  small visual points from the review of BOB-359.

**Recommendation:** let R10 go on with BOB-363.

After R10: R11, asking BobNet by voice (one feature, not designed yet), then R5, routine upkeep. Each has its own go.
