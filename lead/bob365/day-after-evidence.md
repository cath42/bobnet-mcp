# BOB-365, the day after: what ordinary use has shown (Mario, w_fd93d6d7, 2026-12-31)

From 2026-12-30 08:51 CST (Guppy's entry went live) to 2026-12-31 09:38 CST. Times are CST.
**Sources:** Guppy's log on the Mac (`~/Library/Logs/Guppy/brain.log`; which tool ran and when, never the words), poe's transcripts as poe reported them
(m_d7485420), the board and last night's backup. Nobody asked Casper for anything.

## Shown

| What | Record |
|---|---|
| Progress, asked from the phone, answered aloud | 09:42:45, 10:55:31, 12:29:19 |
| Waiting, asked from the phone, answered aloud | 09:43:07 |
| One answer by voice | Q-49, 09:43:35, event 50594, `answer_by_voice` by guppy-tools@mbp-1. Guppy's spoken line began 1.1 s after the record. No confirm step in between |
| Three requests to poe, each marked "by voice, through Guppy", each sent once | See below |
| A reply spoken by itself soon after the request | The third: spoken by the phone 12:30:03 to 12:30:11 (`told 1: spoken`), 21 s after the request was sent |
| A reply fetched when he asked for it | 11:08:59, `from_poe`, then an answer aloud; 12 minutes after the first request and after a restart of Guppy (11:04:57) |

| Request | poe's reply | What the phone did |
|---|---|---|
| 10:56:34 m_ask_7bc9b427 | 10:56:49 m_b0b23c92 | Didn't take it; `missed` (GUP-176) |
| 11:11:04 m_ask_87a9b628 | 11:11:16 m_6cf44ded | Not recorded whether it was spoken |
| | 11:13:46 m_74364fd2 | Didn't take it; `missed` |
| 12:29:42 m_ask_06c09999 | 12:29:56 m_0700553e | Spoken |

All four replies reached Guppy's side. What failed is the last step, on the phone: Guppy's own bug GUP-176, which Finn is fixing.

## Not shown

- **"No, I meant B", "Forget it", Undo on the dashboard:** no such event on any board: none in the backup (to event 51500, 03:00), no such call in Guppy's log at all,
  and Q-49, the only voice answer, has no undo in its live history.
- **A late reply that Guppy speaks by itself.** poe's latest came 2 min 42 s after the request, and the phone didn't take it. The 11:08:59 one was asked for, and the log doesn't
  show that what Guppy said then was poe's reply.
- **"Who is running?" and "what happened lately?" asked by Casper.** `running` ran twice (08:54:14, 09:31:24), both through the Mac's microphone in Finn's checks. `recent` was never asked.
- **Screenshots** of a voice answer on the live dashboard, phone and desktop.
- **The first question after the Mac has slept.**

## Step 8's figures

| Memory of the program, pid 59022, 2026-12-31 09:37 | |
|---|---|
| `ps -o rss=` | 16,928 KB: about 17 MB. Aim: under 100 MB |
| `footprint -p` | 49 MB; peak 73 MB |
| Swap in use on the Mac | 1,898 MB of 3,072 MB |
| Which start | The 13th in Guppy's log since rc.74 went live; started 2026-12-30 14:35:06, up 19 h |

`ps` is low because macOS has moved idle pages out, so the footprint is the figure to go by. Both are under the aim, and so is the peak.

**The backup** of 2026-12-31 03:00 (d8a2d86, five projects, through event 51500) has Q-49 with `voice_through: Guppy` and his words, and w_3ef14e9c with its end
(2026-11-28 11:17:03 UTC, failed). Imported into a local broker of v2 (642b7eb) and exported again, both read the same. The one difference in the whole board is the event
number inside 43 rulings (athletic, guppy, helix): an import numbers the events anew. The local copy is deleted.
