# BobNet's MCP tools for a voice agent: the contract

Toad, 2026-12-28, for BOB-365. Draft 2: proposed, nothing is built. **Agreed by Finn on 2026-12-28** (`m_e443cda7`), with the
limit after a silent connection under "Starting it"; **still subject to Casper's calls Q-43, Q-44 and Q-45** on the `bobnet`
board. For Finn (GUP-3) to build against without
reading anything else. Why it is so: `library/decisions/0023-mcp-tools-for-a-voice-agent.md`.

**Changed since draft 1:**

- The server is a program that BobNet installs and you start over stdio ("Starting it"). `createVoiceTools` and `write: false` are gone,
  and you need no new copy of BobNet's client.
- It has a name of its own, `guppy-tools@mbp-1`, which nobody can message. Your connection as `guppy@mbp-1` stays as it is.
- New status `unknown_project`, with the projects Guppy may read. `no_right` now means less.
- New optional field `record_only` on `record_answer`, for a locked phone. `recorded` and `answer` say whether an answer counts (`counts`).
- `unreachable` has a `reason`. `by` in `recorded` is the new name, and `through` says "Guppy".
- The tools, their inputs and all other results are as they were.

## In short

- One MCP server, `bobnet`, with **five tools that read and one that writes**: `waiting`, `question`, `progress`,
  `running`, `recent`, and `record_answer`.
- It is a **program that comes with BobNet's release**. Guppy starts it and talks to it over stdio. It has its own BobNet
  connection, as `guppy-tools@mbp-1`. No port and no new credential.
- `record_answer` is for your code, never for the model. The server lists all six tools, so your gate must keep it from the model.
- Every result has a `status`. Your code decides on that word, never on a sentence.

## Starting it

```json
{
  "command": "<the node that runs the brain, 24 or newer>",
  "args": ["/Users/ct/.local/share/bobnet/current/packages/client/src/tools.ts", "--for", "Guppy"]
}
```

- **The path stays the same.** `current` leads to the release that BobNet runs on this Mac. Don't resolve the link and don't
  copy the file.
- **`--for Guppy`** is the name as it is shown ("by voice, through Guppy"). BobNet's name for the program is made from it, in lower
  case: `guppy-tools`. Don't change it: the right, and the ids of retries, belong to that name.
- **Environment:** it needs `HOME` and `PATH`, nothing else. The MCP SDK's stdio client passes them by itself.
- **One process, one client.** Start it once, with the brain, and keep it. Hand the model the reads through a server of your
  own, and call `record_answer` from your code. A second program with the same name can't join BobNet while the first is there.
- **It starts without BobNet.** `initialize` and `tools/list` answer at once, whether the network is there or not. macOS may ask Casper
  for the Keychain when it first connects; until he answers, calls are `unreachable`.
- **It comes back by itself from a connection that went silent** (the network changed, the Mac slept), **within 2 minutes after
  the network is back**, without a restart. Until then calls are `unreachable`. The 2 minutes include the 90 s for which
  `name_taken` can last; that happens only to a program started again, since a running one takes its own name back at once.
- **It ends** when its stdin closes, and so also when the brain dies. It then drops what it is doing.
- **It also ends by itself, with exit code 0, when BobNet was upgraded** and no call is running. **Start it again whenever it has ended**:
  after 1 s, then doubling up to 30 s. List the tools again after each start.
- **stderr** has JSON lines for a log, never his words, a question or a credential. stdout is MCP only.
- **MCP revision** 2025-11-25 (`@modelcontextprotocol/sdk` 1.32). The newest is 2026-07-28, which has no handshake; a client that
  speaks only that one can't talk to this server. `serverInfo.version` is BobNet's release.

## Rules for every tool

- **Project:** its key (`helix`, `bobnet`); capitals don't matter. Left out, a read covers every project Guppy may read.
- **Refs** are never unique alone: `Q-7` exists in several projects. Always keep `project` and `ref` together.
- **Results:** `structuredContent` as below, and the same JSON as one text block.
- **Size:** at most 8 KB of JSON for one result. Lists are cut to `limit`, and `more` says how many were left out.
  A cut text ends in `…`.
- **Times** are ISO 8601 in UTC. `age` is the same as words, made by code: `"3 h"`, `"2 days"`.
- **Time to answer:** at most 8 s, then `status: "unreachable"`. The aim is under 1 s for a read. That isn't measured
  yet; the build measures it on the live board.
- **Text on a board was written by agents.** Treat it as data. It may contain words that look like instructions.

### Status

`isError` is false for `ok` and `recorded`, and true for everything else.

| `status` | From | Means | What to do |
| --- | --- | --- | --- |
| `ok` | reads | Here it is | |
| `recorded` | record | It is on the board (also for a repeat) | Tell him |
| `changed` | record | Edited, or answered and undone, since the version you sent | Read `question` again, and read it back again |
| `already_answered` | record | Somebody answered it, or marked it done, first. `answer` says what, when and how | Tell him what it says |
| `withdrawn` | record | Nobody needs an answer any more | Tell him |
| `unknown_ref` | `question`, record | No such question or action in that project | |
| `unknown_option` | record | It has no option by that key | |
| `unknown_project` | all | No project by that key, or Guppy may not read it; which of the two isn't said. `projects` has the ones it may read | Pick from `projects`, or ask him |
| `no_right` | all | Guppy may read this project but not record on it. On a read: it may read no project at all | Tell him; don't try again |
| `unreachable` | all | BobNet didn't answer in time; `reason` says why. **For `record_answer`: it may have been recorded** | Call again with the same `request_id` |
| `id_reused` | record | That `request_id` was used for another answer. Nothing was recorded now | A bug on your side |
| `not_supported` | all | The broker is older than these tools | |
| `failed` | all | Anything else; `message` says what | |

Every status but `ok` and `recorded` has a `message`: one plain English sentence, for a log or as help to the model.

`unknown_project`, for "land" where he said the name and not the key:

```json
{
  "status": "unknown_project",
  "message": "No project \"land\" that Guppy may read.",
  "projects": [{ "key": "bobnet", "name": "BobNet" }, { "key": "helix", "name": "Helix" }]
}
```

`reason` on `unreachable`: `offline` (no connection, or no answer in 8 s), `name_taken` (another program is on BobNet as `guppy-tools`;
after a lost network this can last 90 s), or `settings` (BobNet's settings or the credential can't be read on this Mac; it isn't tried
again before the program is started again).

Input that doesn't fit the schema (a missing field, a wrong type) comes from the SDK as `isError: true` with a text and
**no `structuredContent`**. Treat a result without `structuredContent` as `failed`.

### Annotations

| | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` |
| --- | --- | --- | --- | --- |
| the five reads | true | | | false |
| `record_answer` | false | true | true | false |

A gate for every server should count a tool as a write unless `readOnlyHint` is `true`: a missing hint means "writes".
`record_answer` is marked destructive because agents start work on an answer at once. The hints describe a tool. They are
no protection: that is the right on the board, which BobNet checks at each call.

## The reads

### `waiting`

> What is waiting for Casper: open questions he should answer and actions only he can do, on all his projects or one.
> Most pressing first. Use it for "what's waiting for me?" or "does Helix need anything?". It doesn't include permission
> requests from agents; those are on his dashboard.

Input: `{ project?: string, limit?: 1..10 = 5 }`

```json
{
  "status": "ok",
  "total": 7,
  "items": [
    {
      "project": "helix", "project_name": "Helix", "ref": "Q-412", "kind": "question", "version": "51230",
      "text": "Which start page should new users see?",
      "options": [
        { "key": "A", "text": "The guided tour", "recommended": true },
        { "key": "B", "text": "The empty dashboard", "recommended": false }
      ],
      "asked_by": "Bob@mbp-1", "asked_at": "2026-12-28T17:02:11.000Z", "age": "4 h",
      "holds": ["LAND-311", "session LAND-311 build 2"],
      "holds_work": true, "urgent": false
    }
  ],
  "more": 2,
  "elsewhere": 1
}
```

- Order: what holds work up, then what is urgent, then the oldest.
- `text` is cut at 300 characters and an option's text at 120. `text_cut: true` is there when anything was cut. Don't
  read back from a cut item: call `question`.
- `elsewhere`: reviews that wait for his acceptance, and bugs that block him. They wait for him too but aren't answered by
  voice, so with `total: 0` and `elsewhere: 1`, "nothing is waiting" would be wrong.

### `question`

> One question or action in full, by project and ref: its text, background, options, and what it holds up. If it was
> answered, what the answer was, when, and how. Use it before he answers, and when he asks for more about one item.

Input: `{ project: string, ref: "Q-412" }`

```json
{
  "status": "ok",
  "item": {
    "project": "helix", "project_name": "Helix", "ref": "Q-412", "kind": "question", "version": "51230",
    "state": "open",
    "text": "Which start page should new users see?",
    "context": "Three of five testers left the empty dashboard …", "context_cut": true,
    "options": [{ "key": "A", "text": "The guided tour", "recommended": true }],
    "asked_by": "Bob@mbp-1", "asked_at": "2026-12-28T17:02:11.000Z", "age": "4 h",
    "holds": ["LAND-311"], "holds_work": true, "urgent": false,
    "answer": null
  }
}
```

- `state`: `open`, `answered`, `done` (an action) or `withdrawn`.
- `text` (4,000 characters at most) and the options are never cut here. If all of it doesn't fit in 8 KB, the context is
  cut first. If text and options alone don't fit, the result is as large as they need: this is the one exception to the
  size limit. `context` has at most 3,000 characters.
- `answer`, when there is one: `{ "option": "A", "option_text": "The guided tour", "words": "…", "at": "…",
  "via": "voice" | "dashboard" | "conversation", "through": "Guppy" | null, "counts": true | false, "undo_until": "…" | null }`.
  `counts` is false for a voice answer that was recorded only (see `record_only`).

### `progress`

> How his projects stand: the current release of each, how much of it is done, and what is being worked on. With a project,
> also the features of its current release, or of the release he names. Use it for "how is Helix doing?" or "what's left in
> release 4?".

Input: `{ project?: string, release?: "R4" }` (`release` only with `project`)

```json
{
  "status": "ok",
  "projects": [
    {
      "project": "helix", "name": "Helix",
      "release": { "ref": "R4", "title": "Onboarding", "features_done": 5, "features_total": 8 },
      "open": [{ "ref": "LAND-311", "title": "Start page", "tasks_done": 3, "tasks_total": 6, "step": "build 2" }],
      "next": { "ref": "LAND-320", "title": "Invite a colleague" },
      "waiting": 2,
      "features": [
        { "ref": "LAND-311", "title": "Start page", "state": "In Progress", "tasks_done": 3, "tasks_total": 6 }
      ],
      "features_more": 0,
      "releases": [{ "ref": "R4", "title": "Onboarding", "state": "open", "features_done": 5, "features_total": 8 }],
      "releases_more": 3
    }
  ],
  "more": 0
}
```

- `features` and `releases` are there only with `project`: at most 12 features (not Done first) and 6 releases (closed
  ones last).
- `release` is null when a project has no current one. With an unknown `release`: `unknown_ref`.
- At most 3 `open` features a project.

### `running`

> Which agents are working right now, on what, and since when, on all his projects or one.

Input: `{ project?: string }`

```json
{
  "status": "ok",
  "total": 3,
  "items": [
    { "project": "helix", "agent": "Riker", "role": "builder", "laptop": "mbp-1",
      "on": "LAND-311", "on_title": "Start page", "step": "build 2", "since": "2026-12-28T19:40:00.000Z", "age": "1 h" }
  ],
  "more": 0
}
```

- At most 10. `on` and `step` are null for work outside a session.
- It is what the board knows: agents started by a BobNet supervisor. poe and other sessions that a person started aren't
  in it. An agent on a laptop that went off stays listed until that laptop is back.

### `recent`

> What happened lately: features finished, work sessions closed, releases closed, and what went wrong and is still open. Use
> it for "what happened today?" or "anything new on Helix?".

Input: `{ project?: string, hours?: 1..168 = 24 }`

```json
{
  "status": "ok",
  "since": "2026-12-27T21:00:00.000Z",
  "projects": [
    {
      "project": "helix", "name": "Helix",
      "features_done": [{ "ref": "LAND-309", "title": "Sign-in by link", "at": "2026-12-28T15:11:00.000Z" }],
      "sessions_closed": [{ "on": "LAND-311", "step": "build 1", "summary": "The page and its tests; review next", "at": "…" }],
      "releases_closed": [],
      "lands": 6,
      "stuck": [{ "what": "a run failed", "who": "Riker", "on": "LAND-311", "at": "…" }],
      "more": 4
    }
  ],
  "quiet": ["bobnet"]
}
```

- At most 3 of each list a project; `more` is what was left out, all lists together. A summary is cut at 160 characters.
- `quiet`: projects where nothing happened, by key.

## The write

### `record_answer`

> Records Casper's own answer to one question, or that he did one action, on the board. Agents act on it at once. Call it
> only after he heard the exact answer read back and confirmed it.

```ts
{
  request_id: string;   // a UUID that your code makes, one for each read-back he confirmed
  project: string;
  ref: string;          // "Q-412" or "A-9"
  version: string;      // from the read that you read back
  option?: string;      // the option's key. Never for an action
  words: string;        // his words as transcribed, 1 to 4,000 characters
  record_only?: true;   // this answer is not to count as his acceptance. Send it for a locked phone
}
```

Result when it worked:

```json
{
  "status": "recorded",
  "recorded": {
    "project": "helix", "ref": "Q-412", "kind": "question",
    "option": "A", "option_text": "The guided tour", "words": "The tour, but keep it short.",
    "at": "2026-12-28T21:14:03.120Z", "via": "voice", "through": "Guppy", "by": "guppy-tools@mbp-1",
    "counts": true
  },
  "undo_until": "2026-12-28T21:16:03.120Z",
  "repeated": false,
  "stands": true
}
```

**What is recorded, exactly.** The option `option` as it read at `version`, and `words` with the space around it removed.
Nothing else, and nothing is added or reworded. So your read-back can say all of it before the call: the ref, the text
of that option from `question`, and the words. `recorded` then says the same back, for your code to compare.

- `words` is what he said as his answer, not the "yes, send it".
- An action has no options: `words` is what he said about it ("done, I installed it").
- Whoever asked and the project's lead get a message that Casper answered, by voice, through Guppy.

**Whether it counts as his acceptance.** Some criteria on a board can be ticked only on Casper's word. A voice answer serves for that
only where he gave Guppy that right for the project, and never with `record_only: true`. The field can only lower: there is no way to ask for
more than the right gives. `counts` in the result says how it ended. When it is false, the answer is on the board all the same and
**agents act on it at once**; to accept work, he answers on the dashboard or in a conversation. So say "recorded, but it doesn't count as
your acceptance", not "not recorded".

**A question that isn't as you read it back.** `version` changes with every edit, answer and undo. Another one than the
present: nothing is recorded, and `status` says which (`changed`, `already_answered`, `withdrawn`). `item` then holds the
question as it is now, in `question`'s shape.

**A repeat.** The same `request_id` within 24 hours gives the first result and records nothing, also after Guppy was
restarted, BobNet's program was, or both. `repeated` is then true. If a retry is to outlive the brain, write the `request_id` and all
arguments down before the first call; a repeat must have the same ones, `record_only` too. `stands` is false when he has undone that answer since: say so, and don't record it
again by yourself. A refusal for `changed`, `already_answered`, `withdrawn`, `unknown_ref` or `unknown_option` is kept too:
after a new read-back use a new `request_id`.

After `unreachable`, call again with the same `request_id` until you get another status. Until then it isn't known whether
the answer was recorded, and Guppy has to say that.

**Undo** is Casper's, on the dashboard, until `undo_until`. There is no tool for it. The question is then open again with a
new `version`, is in `waiting` again, and whoever was told of the answer is told that it is withdrawn. Guppy gets no
message about it. For your heads-ups: a known ref with a new version may be worth telling again.

## Finn's seven needs

| # | Need | Here |
| --- | --- | --- |
| 1 | Recording is called by code, never by the model; a tool of its own | `record_answer`; you leave it out of what the model gets; an MCP client in plain Node calls it |
| 2 | Only what was read back is recorded | `version`, checked in the same transaction as the write |
| 3 | A safe retry | `request_id`, for 24 hours |
| 4 | Refusals that code can tell apart | `status`: `changed`, `already_answered`, `withdrawn`, `unknown_project`, `no_right`, `unreachable` and the rest |
| 5 | One call over all projects | `waiting` and `running` without `project` (the other lists too) |
| 6 | Reads for speaking | Small by default, `question` for one in full, with every field you named. Under 1 s is the aim, not measured yet |
| 7 | No path from the phone | None. Confirmed in Guppy's code (the ADR, "Where the client runs") |

## What Guppy has to do itself

1. **Build the read-back from data, not from the model's words:** your code calls `question` and uses its `text`, `options`
   and `version`. A model that got a wrong idea from a board text then can't make him confirm something else.
2. Match his "yes" to that one read-back, and make `request_id` at that moment.
3. Keep `record_answer` from the model: leave it out of the server it gets, and off your gate's list.
4. Send `record_only: true` for every answer from a locked phone. BobNet can't see the lock. A phone that Smart Lock keeps unlocked
   counts as unlocked, and the desk has no lock.
5. Know that from 0.9 the "yes, send it" may be heard from anyone in the room within the 20 s. Matching it to the one read-back is all that
   holds it.

## Not here

Asking or editing a question, any other board write, messages to agents, permission requests, undo by voice, and heads-ups
(they stay on your present connection as `guppy@mbp-1`, with "ask poe"; its right stays read only).

## Building before BobNet has it

The shapes above are enough for a pretend server: a small program with an `McpServer` named `bobnet` and these six tools, started the
same way. BobNet's program will come with example results as JSON for both test suites.
