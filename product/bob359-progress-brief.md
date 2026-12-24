# BOB-359: revision brief for Daisy (project progress only)

Casper's verdict on the prototype, 2026-12-24, verbatim (Q-35):

> Looks good, not quite sure i can read the project progress, for r13 for example I know I've completed 16 of 27
> so a bit over 50% and I know for the current one (17) I've completed design and build a, b and both review
> sessions and currently on build c which is the last planned (maybe?). Thats what I want to know and see

## Change

The Projects part of the Overview, so that one project's row answers both questions at a glance, on a phone too.
Criteria: BOB-359 AC 5 (amended) and the new session-track criterion.

1. **The release, as numbers as well as a picture:** its name, "16 of 27" and "59%". Features, not tasks.
2. **The current feature's session track**, readable without a tap: design, build A, review A, build B, review B,
   build C, in order, each with its name, each done, current or planned. The difference must not rest on colour
   alone.
3. **Whether the plan may still grow** (his "last planned (maybe?)"): show that build C is the last planned and
   that more may be added. A review can send work back and add sessions.

## Sample data

Helix as the test case: R13, 16 of 27 done, the 17th feature open. Design, build A, review A, build B, review B
done; build C current, last planned, may grow. Invent the feature's name and ref and keep them marked as sample.

Also draw, in the same row:
- sessions still planned after the current one (current is build B);
- a plan marked final;
- **no plan recorded** (the case for every project today): done and current sessions, and the words that no plan
  is recorded. No guessed or greyed-out next sessions;
- a long track (8 or more sessions) at 390 px with no sideways scroll;
- no feature open.

## Not in scope

- The week, Needs you, Problems, Agents, the agent's detail and Efficiency: approved, unchanged.
- The order of the Overview's parts (Projects stays where it is on the phone).
- The agent page or row-in-place switch: leave both until Casper picks.
- The project's own page, the Roadmap and the feature's steps view.
- Any app, broker or supervisor code. How a plan gets recorded (BOB-362, Toad).

## Done

The same link redeployed (assets only, from a clean directory), screenshots at 390 and 1440 of each state above
in `design/BOB-359/shots/`, and `spec.md` updated. Then Peach asks Casper for his verdict with the link and what
changed.
