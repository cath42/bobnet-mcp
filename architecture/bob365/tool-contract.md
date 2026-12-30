# BobNet's MCP tools for a voice agent: the contract

Toad, 2026-12-29, for BOB-365. Draft 6. The program is written, with its schemas and example results. For Finn (GUP-3) to build against without reading anything else. Why it is so:
`library/decisions/0023-mcp-tools-for-a-voice-agent.md`, accepted on Casper's answers to Q-43, Q-44 and Q-45 (2026-12-28).

| Part | Agreed with Finn |
| --- | --- |
| The six tools and "Starting it" | **Yes**, 2026-12-28 (`m_e443cda7`), as draft 2 had them |
| "Asking poe": `ask_poe` and `poe_replies` | **Yes**, 2026-12-28 (`m_012206f0`), with both limits: 30 days, and a told reply that may come once more |
| What draft 3 took out of `record_answer` | **Yes**, the same |
| The 30 days of a reply, corrected after that: sooner when the program was off for 30 days (`poe_replies`) | **Yes**, 2026-12-28 (`m_23a8c11e`) |
| What draft 4 made exact (the list below) | Sent to Finn on 2026-12-28 |
| The two settings in the entry (draft 5) | **Yes** to both, 2026-12-29 (`m_4172e2ed`): `args` now, `env` with GUP-3. The text of the entry is new to Finn |
| Draft 6: no read-back, and a correction by `replaces` | Finn has it and builds against it (Mario, `m_43164297`, 2026-12-29) |
| Draft 6: `take_back_answer` | New to Finn |

**Changed since draft 5**, on Casper's word of 2026-12-29 that talking to Guppy "should be a conversation like it is now":

- **The read-back and his yes to it are dropped**, for answers and for requests to poe. He says it, Guppy does it and says that it did. It asks only when
  it can't tell what he means. The texts of `record_answer` and `ask_poe`, and of the fields `request_id`, `version` and `words`, say so.
- **`request_id` is one for each answer or request**, since one sentence can hold two.
- **New: a correction.** `record_answer` takes `replaces`, the `request_id` of the answer that this one takes the place of, instead of `version` ("A correction").
  So `version` is now optional in the schema, and exactly one of the two must be there. No status and no result is new.
- **New: a ninth tool, `take_back_answer`**, for your code: he takes back an answer or a done mark that he gave by voice, without giving another. One new status,
  `taken_back`.
- **"What Guppy has to do itself" is a new list.**

**Changed since draft 4.** No tool, status, input or result is different:

- **"Starting it" has the entry for Guppy's list, whole**, with two settings that keep the program's memory under 100 MB: a node argument in `args`, and
  `NODE_COMPILE_CACHE` in `env`. "The two settings" says what each does, and what is measured.
- **After an upgrade it ends within about a minute**, not at once: it looks once a minute.
- **The reads' time is measured** against a broker on the same Mac: a few milliseconds. On the live board it isn't yet.

**Changed since draft 3**, all found while the schemas and examples were written. No tool, status or input field is new:

- **The answer is in `item.answer`**, also on `already_answered`; there is no `answer` beside `item`. `unknown_option` has `item` too. `repeated` and `stands`
  come only with `recorded`, `repeated` also with `sent` ("The write").
- **`projects` has two shapes, told apart by `status`:** the rows on `ok` from `progress` and `recent`, and `{ key, name }` on `unknown_project` ("Results").
- **`progress`:** an unknown release is `unknown_ref`, and a release without a project is `failed`. `release` is always the current one, and one that you name is
  always among `releases`.
- **What may be null** is now written down for each tool, and `releases_closed` has a shape: `{ ref, title, at }`.
- **8 KB is 8,192 bytes** of the JSON in UTF-8, counted once, and "about 32 KB" is 32,768. `recorded` is never cut ("Rules for every tool").
- **`poe_replies` keeps `no_right`** in its schema, though nothing gives it today.
- **The example results are there:** the last section has the folder.
- **Two facts of `poe_replies`, added after draft 4 was sent**, as the program was built: it can be empty for a moment after a start, and a reply's
  `request_id` is in lower case.

**Changed since draft 2:**

- **Two new tools, `ask_poe` and `poe_replies`**, with the new statuses `sent`, `unknown_request` and `looks_secret` ("Asking poe").
- **Every voice answer counts as his acceptance** (Casper: "A always"), from a locked phone too. So `record_only` is gone from `record_answer`, and
  `counts` from `recorded` and `answer`. There is nothing to send or say about a locked phone.
- **Undo lasts 24 hours**, so `undo_until` is a day later.
- Nothing else: the other tools, inputs and results are as you agreed them.

## In short

- One MCP server, `bobnet`, with nine tools. **Five read:** `waiting`, `question`, `progress`, `running`, `recent`. **Two write to a board:**
  `record_answer` and `take_back_answer`. **Two ask poe:** `ask_poe` and `poe_replies`.
- It is a **program that comes with BobNet's release**. Guppy starts it and talks to it over stdio. It has its own BobNet
  connection, as `guppy-tools@mbp-1`. No port and no new credential.
- `record_answer`, `take_back_answer`, `ask_poe` and `poe_replies` are for your code, never for the model. The server lists all nine, so your gate must keep
  these four from it.
- Every result has a `status`. Your code decides on that word, never on a sentence.

## Starting it

The entry for the list in Guppy's `brain/config.ts`, which has `homedir` and `join` already:

```ts
{
  kind: "program", name: "bobnet", says: "BobNet",
  command: process.execPath, // the node that runs the brain, 24 or newer
  args: [
    "--max-semi-space-size=2", // for node, so it stands before the file
    join(homedir(), ".local/share/bobnet/current/packages/client/src/tools.ts"),
    "--for", "Guppy",
  ],
  env: { NODE_COMPILE_CACHE: join(homedir(), "Library/Caches/Guppy/bobnet-tools") }, // a folder, no secret
  tools: ["waiting", "question", "progress", "running", "recent"],
  code: ["record_answer", "take_back_answer", "ask_poe", "poe_replies"],
},
```

**Until Guppy has the field `env` (GUP-3), leave that line out.** The rest works with Guppy as it is: a program there gets `HOME` and `PATH`, which is all that
this one needs. `env` has to add to those two, not replace them. `says` is yours to choose.

- **The path stays the same.** `current` leads to the release that BobNet runs on this Mac. Don't resolve the link and don't
  copy the file.
- **`--for Guppy`** is the name as it is shown ("by voice, through Guppy"). BobNet's name for the program is made from it, in lower
  case: `guppy-tools`. Don't change it: the right, and the ids of retries, belong to that name.
- **Environment:** it needs `HOME` and `PATH`. `NODE_COMPILE_CACHE` only saves memory. Nothing else.
- **One process, one client.** Start it once, with the brain, and keep it. Hand the model the reads through a server of your
  own, and call the other four from your code. A second program with the same name can't join BobNet while the first is there.
- **It starts without BobNet.** `initialize` and `tools/list` answer at once, whether the network is there or not. macOS may ask Casper
  for the Keychain when it first connects; until he answers, calls are `unreachable`.
- **It comes back by itself from a connection that went silent** (the network changed, the Mac slept), **within 2 minutes after
  the network is back**, without a restart. Until then calls are `unreachable`. The 2 minutes include the 90 s for which
  `name_taken` can last; that happens only to a program started again, since a running one takes its own name back at once.
- **It ends** when its stdin closes, and so also when the brain dies. It then drops what it is doing.
- **It also ends by itself, with exit code 0, within about a minute after BobNet was upgraded**, when no call is running. **Start it again whenever it has ended**:
  after 1 s, then doubling up to 30 s. List the tools again after each start.
- **stderr** has JSON lines for a log, never his words, a question, a reply or a credential. stdout is MCP only.
- **MCP revision** 2025-11-25 (`@modelcontextprotocol/sdk` 1.32). The newest is 2026-07-28, which has no handshake; a client that
  speaks only that one can't talk to this server. `serverInfo.version` is BobNet's release.

### The two settings

Without them the program takes 134 to 156 MB, and **works just the same**. With both, the aim is under 100 MB.

| Setting | What it does |
| --- | --- |
| `--max-semi-space-size=2` | Node keeps less memory free for new objects |
| `NODE_COMPILE_CACHE` | Node keeps the program's compiled code in this folder, and at the next start doesn't load the tool that turns TypeScript into JavaScript |

- **The value holds no secret:** it is the path of a folder, and can stand in Guppy's repo. Node puts compiled code there, and nothing of what was asked or answered.
- **The folder is Guppy's own**, `~/Library/Caches/Guppy/bobnet-tools`. Give its whole path: nothing expands a `~` there. Node makes it, with the folders above it. It grows
  by 1 to 2 MB with each release, and may be deleted at any time. If node can't write there, the program works without the cache.
- **The first start after a release takes about 30 MB more** (nearer 40 in the table below), and so does the first of all, **for as long as that program runs**. Node writes
  the cache only when the program ends, so the next start is the first to gain from it. Ending it by its stdin or a SIGTERM writes the cache; a SIGKILL doesn't.

**What is measured** (mbp-1, node 24.16):

- **After 141 calls** against a broker on the same Mac, by `ps`: 156 MB without the settings on a quiet Mac. On a Mac short of memory, where `ps` shows less, 143 MB without
  them, and 70 and 71 MB with both. **About 85 MB with both on a quiet Mac is an estimate.**
- **This entry's start**, with nothing in its environment but `HOME`, `PATH` and the cache, 3 s after one call, not connected to BobNet:

| Started | `ps` | Footprint |
| --- | --- | --- |
| Without the settings (one start) | 123 MB | 80 MB |
| With `args` alone, as before Guppy has `env` (two starts) | 112 and 61 MB | 65 and 65 MB |
| With both, no cache yet (first after an upgrade, and one before it) | 118 and 119 MB | 74 and 74 MB |
| With both, from the second start on (three starts) | 77 to 78 MB | 38 to 39 MB |

The footprint is the memory that belongs to the program alone, and the steadier figure. Whether `args` alone stays under 100 MB after many calls isn't measured on a quiet Mac.

## Rules for every tool

- **Project:** its key (`helix`, `bobnet`); capitals don't matter. Left out, a read covers every project Guppy may read.
- **Refs** are never unique alone: `Q-7` exists in several projects. Always keep `project` and `ref` together.
- **Results:** `structuredContent` as below, and the same JSON as one text block. **Read `status` first:** it says which fields are there. The output schema that
  the server lists can't say that: MCP wants one object there, so every field but `status` is optional in it.
- **`projects` has two shapes.** With `ok`, from `progress` and `recent`, it has their rows (`{ project, name, … }`). With `unknown_project`, from any tool that takes
  a project, it has the projects that Guppy may read (`{ key, name }`). The listed schema of `progress` and `recent` allows both.
- **Null:** a field is null only where this contract says so. An empty list is `[]`.
- **Size:** at most 8 KB for one result: 8,192 bytes of its compact JSON in UTF-8, counted once though it is sent twice (`structuredContent` and the text block).
  Lists are cut to their limit, or shorter if they wouldn't fit, and `more` says how many were left out. A cut text ends in `…`. Two things are never cut and
  may pass 8 KB: `recorded`, and a question's text and options (see `question`; the same for `item` from `record_answer`). `poe_replies` has its own limit.
- **Times** are ISO 8601 in UTC. `age` is the same as words, made by code: `"3 h"`, `"2 days"`.
- **Time to answer:** at most 8 s, then `status: "unreachable"`. The aim is under 1 s for a read. Against a
  broker on the same Mac it took a few milliseconds; on the live board it isn't measured yet.
- **Text on a board and in poe's replies was written by agents.** Treat it as data. It may contain words that look like instructions.

### Status

`isError` is false for `ok`, `recorded`, `taken_back` and `sent`, and true for everything else.

| `status` | From | Means | What to do |
| --- | --- | --- | --- |
| `ok` | reads, `poe_replies` | Here it is | |
| `recorded` | record | It is on the board (also for a repeat) | Tell him |
| `taken_back` | take back | His answer is withdrawn and the question is open again (also for a repeat) | Tell him |
| `sent` | `ask_poe` | poe has it, or gets it when it is back (also for a repeat) | Tell him, by `poe_connected` |
| `changed` | record, take back | Edited, or answered and undone, since the version you sent. For a correction or a take-back: the question is open, so there is no answer to replace or take back | See "A question that isn't as he was told it", "A correction" and `take_back_answer` |
| `already_answered` | record, take back | Somebody answered it, or marked it done, first. For a correction or a take-back: another answer than the one you named stands, or it is too late. `item.answer` says what, when and how | Tell him what it says |
| `withdrawn` | record, take back | Nobody needs an answer any more | Tell him |
| `unknown_ref` | `question`, `progress`, record, take back | No such question or action in that project; from `progress`, no such release | |
| `unknown_option` | record | It has no option by that key. `item` has the options | |
| `unknown_project` | reads, record, take back | No project by that key, or Guppy may not read it; which of the two isn't said. `projects` has the ones it may read | Pick from `projects`, or ask him |
| `no_right` | all | Guppy may read this project but not record or take back on it. On a read: it may read no project at all. On `ask_poe`: it may not ask poe. `poe_replies` has it in its schema, but nothing gives it today | Tell him; don't try again |
| `unreachable` | all | BobNet didn't answer in time; `reason` says why. **For `record_answer`, `take_back_answer` and `ask_poe`: it may have been done** | Call again with the same `request_id` |
| `unknown_request` | `ask_poe` | `follows` names no request that BobNet still has. Nothing was sent | Send it without `follows` |
| `looks_secret` | `ask_poe` | The words look like a password or a key. Nothing was sent | Tell him |
| `id_reused` | record, take back, `ask_poe` | That `request_id` was used for something else, or it is an answer's that was taken back or corrected before it arrived. Nothing was done now | A bug on your side, but for that last case |
| `not_supported` | all | The broker is older than these tools | |
| `failed` | all | Anything else; `message` says what | |

Every status but `ok`, `recorded`, `taken_back` and `sent` has a `message`: one plain English sentence, for a log or as help to the model.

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
| `take_back_answer` | false | true | true | false |
| `ask_poe` | false | true | true | false |
| `poe_replies` | false | false | true | false |

A gate for every server should count a tool as a write unless `readOnlyHint` is `true`: a missing hint means "writes".
`record_answer` and `take_back_answer` are marked destructive because agents act on an answer, and on its withdrawal, at once, and `ask_poe` because poe may. `poe_replies` isn't read-only: `told` takes
replies off the list. The hints describe a tool. They are
no protection: that is the right on the board, which BobNet checks at each call, and for `ask_poe` the one recipient that BobNet holds.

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
  take an answer to a cut item: call `question` first.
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
  size limit for a question; its context is then only `…`. `context` has at most 3,000 characters, and is null when there is none.
- `answer`, when there is one: `{ "option": "A", "option_text": "The guided tour", "words": "…", "at": "…",
  "via": "voice" | "dashboard" | "conversation", "through": "Guppy" | null, "undo_until": "…" | null }`. Otherwise it is null.
  - `option` and `option_text` are null when he chose none, and for an action. `words` is null when he said none, as with a click on the dashboard.
  - `through` is null unless `via` is `voice`. `undo_until` is null when the answer can't be undone, or no longer.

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
- `release` in the result is always the project's current one, also when you name another; it is null when there is none. The one you name is always among
  `releases`, and `features` are its features.
- An unknown `release` is `unknown_ref`. A `release` without `project` is `failed`, since its ref is in more than one project.
- At most 3 `open` features a project. `step` is null for a feature with no session open now, and `next` is null when nothing comes next.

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

- At most 10. `on`, `on_title` and `step` are null for work outside a session.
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
- `releases_closed` has `{ "ref": "R3", "title": "Import", "at": "…" }`.
- In `stuck`, `who` is null when it was no agent's run, such as a failed CI run, and `on` when it belongs to no feature.
- `quiet`: projects where nothing happened, by key.

## The write

### `record_answer`

> Records Casper's own answer to one question, or that he did one action, on the board. Agents act on it at once. Call it only when it is
> clear which question he answers and what his answer is; if it isn't, ask him first. When he corrects an answer recorded here in the last 24
> hours, name that one in replaces. Then tell him from the result what was recorded.

```ts
{
  request_id: string;   // a UUID that your code makes, one for each answer; the same one to try again
  project: string;
  ref: string;          // "Q-412" or "A-9"
  version?: string;     // from the read that he answers. Not with replaces
  replaces?: string;    // the request_id of the answer that this one corrects. Not with version
  option?: string;      // the option's key. Never for an action
  words: string;        // his words as transcribed, 1 to 4,000 characters. Never the model's wording
}
```

**Exactly one of `version` and `replaces`.** With both, or neither, it is `failed` and nothing is recorded.

The fields' texts in the listed schema:

| Field | Text |
| --- | --- |
| `request_id` | A UUID, one for each answer; the same one to try again |
| `version` | From the read that he answers; left out with replaces |
| `replaces` | The request_id of the answer that this one corrects, instead of version |
| `words` | His words as transcribed |

Result when it worked:

```json
{
  "status": "recorded",
  "recorded": {
    "project": "helix", "ref": "Q-412", "kind": "question",
    "option": "A", "option_text": "The guided tour", "words": "The tour, but keep it short.",
    "at": "2026-12-28T21:14:03.120Z", "via": "voice", "through": "Guppy", "by": "guppy-tools@mbp-1"
  },
  "undo_until": "2026-12-29T21:14:03.120Z",
  "repeated": false,
  "stands": true
}
```

**What is recorded, exactly.** The option `option` as it read at `version`, and `words` with the space around it removed.
Nothing else, and nothing is added or reworded. `recorded` has all of it: the ref, the text of that option and the words. **Tell him from
`recorded` what was done**, not from what the model meant to do. That is how he hears a mistake.

- `words` is what he said as his answer. When one sentence answers two questions, that is two calls, each with an id of its own; the words may be the same.
- An action has no options: `words` is what he said about it ("done, I installed it"). `recorded.option` and `recorded.option_text` are then null, as they are
  when you send no `option`.
- `recorded` is never cut.
- Whoever asked and the project's lead get a message that Casper answered, by voice, through Guppy.

**It counts as his acceptance, always.** Some criteria on a board can be ticked only on Casper's word. A voice answer is his word there, as one from the
dashboard is, from a locked phone too. Where Guppy has no right to answer, nothing is recorded: `no_right`.

**A question that isn't as he was told it.** `version` changes with every edit, answer and undo. Another one than the
present: nothing is recorded, and `status` says which (`changed`, `already_answered`, `withdrawn`). `item` then holds the
question as it is now, in `question`'s shape, and so it does for `unknown_option`. An answer that is there is in `item.answer`, nowhere else.
On `changed`, compare the text and options in `item` with those he answered. When they are the same (it was answered and undone), send his answer again with
`item.version` and a new `request_id`. When they aren't, tell him what the question says now: he answered another text.

**A repeat.** The same `request_id` within 24 hours gives the first result and records nothing, also after Guppy was
restarted, BobNet's program was, or both. `repeated` is then true. If a retry is to outlive the brain, write the `request_id` and all
arguments down before the first call; a repeat must have the same ones, `version` or `replaces` too, else it is `id_reused`. `stands` is false when that answer is
no longer the last word: he undid it, or a correction replaced it. Say so, and don't record it again by yourself. A refusal for `changed`, `already_answered`, `withdrawn`, `unknown_ref` or `unknown_option` is kept too:
for a new try use a new `request_id`. Its repeat gives the same refusal, with `item` as it was then, and doesn't say that it is one: `repeated` and
`stands` come only with `recorded`.

After `unreachable`, call again with the same `request_id` until you get another status. Until then it isn't known whether
the answer was recorded, and Guppy has to say that.

### A correction

"No, I meant B", right after an answer or within its 24 hours:

```json
{
  "request_id": "7c1f0f52-7a43-4a86-9b1e-5d2f6f3f0a10",
  "project": "helix", "ref": "Q-412",
  "replaces": "1c1f0f52-7a43-4a86-9b1e-5d2f6f3f0a10",
  "option": "B", "words": "No, I meant the empty one."
}
```

BobNet takes the first answer back and records this one, both or neither. The result is an ordinary `recorded`, with a new `undo_until`, 24 hours from now.

- **It works when the answer that `replaces` names stands:** recorded by `record_answer` through this program's name, on this same question or action, still
  its last word, and not older than 24 hours.
- **No `version`:** a question can't be edited while it is answered. So as long as that answer stands, its text and options are the ones he answered.
- **Anything else records nothing**, and the first answer, if it stands, goes on standing. The status says how the question is now, with `item`:

| What is the case | `status` | How your code sees it | What to do |
| --- | --- | --- | --- |
| He undid it, and the question is open. Or the first was never recorded, or the id is wrong | `changed` | `item.state` is `open` | Send it as an ordinary answer, by "A question that isn't as he was told it" |
| He undid it and answered again elsewhere, or a later correction replaced it | `already_answered` | `item.answer.at` isn't the `recorded.at` of the answer you named | Tell him what stands. If it is from a later correction of yours, name that one |
| Too late: older than 24 hours | `already_answered` | `item.answer.at` **is** that `recorded.at`, and `undo_until` is null | Tell him. Voice and the dashboard can't change it any more; he can ask poe |
| He undid it, and it was withdrawn | `withdrawn` | | Tell him |
| `option` isn't one of its options | `unknown_option` | The first answer still stands | |
| The right was taken away | `no_right` | The first answer still stands | Tell him; Undo on the dashboard still works |

An id that isn't known, or is that of a refusal, of another question or of another program's answer, isn't told apart: it names no answer that can be replaced here, so
the status is the one for the question as it is, by the same table.

- **A correction of a correction** names the newest `request_id`, the one that stands. Each correction has 24 hours of its own.
- **Repeats:** the correcting call again gives its first result, as any repeat. The first call again gives its own result with `stands: false`.
- **After `unreachable` on the first answer**, don't repeat it only to correct it: that could record what he has just taken back. Send the correction with `replaces` at once.
  If the first was recorded, it is replaced. If not, you get `changed` with an open question.
- **The id in `replaces` is used up by the correction**, as the one in a take-back is: if the first wasn't recorded, **that id can't record any more**. An answer that is still
  on its way is refused when it arrives, and a repeat of it is `id_reused`.
- **A refused correction is kept under its id**, as any refusal: the next try has a new `request_id`.
- **Whoever was told of the first answer gets one message**, which says what holds now and that the first is withdrawn.
- **It always leaves an answer.** "Forget it", "that was for the other question" and, for an action, "no, I haven't done it" are no corrections: that is
  `take_back_answer`. For an action, a correction only changes what he said about it; it stays done.

### `take_back_answer`

For your code, never for the model, as `record_answer`.

> Takes back Casper's own answer to one question, or his word that he did one action, when it was recorded here in the last 24 hours. The question is
> open again, and whoever was told hears that it is withdrawn. Call it only when he says that this answer shouldn't stand. If he gives another
> answer to the same question instead, that is record_answer with replaces. Then tell him from the result whether it was taken back.

```ts
{
  request_id: string;   // a UUID that your code makes, one for each take-back; the same one to try again. Not the answer's
  project: string;
  ref: string;          // "Q-412" or "A-9"
  takes_back: string;   // the request_id of the answer that he takes back
  words: string;        // his words as transcribed, "No, forget it", 1 to 4,000 characters. Never the model's wording
}
```

| Field | Text |
| --- | --- |
| `request_id` | A UUID, one for each take-back; the same one to try again |
| `takes_back` | The request_id of the answer that he takes back |
| `words` | His words as transcribed |

```json
{
  "status": "taken_back",
  "at": "2026-12-28T21:16:40.000Z",
  "item": { "project": "helix", "ref": "Q-412", "version": "51361", "state": "open", "answer": null, "…": "the rest as in question" },
  "repeated": false,
  "stands": true
}
```

- **It does what Undo on the dashboard does.** The question is open and in `waiting` again, and holds up again what it held. The lead, whoever asked and whoever was told of the answer
  get a message that it is withdrawn, with `words`. Those are also in the question's history.
- **`item` is the question as it is now**, in `question`'s shape. **Its `version` is the one that a new answer needs**; you needn't read again. Its text and options are the ones he answered.
- **It works for the same answers as a correction:** recorded by `record_answer` through this program's name, on this same question or action, still its last word, and not older than
  24 hours. Never for an answer from the dashboard, a conversation or another program.
- **Otherwise the board stays as it is**, and the status says how the question is now, with `item`:

| What is the case | `status` | How your code sees it | What to do |
| --- | --- | --- | --- |
| No answer stands: he undid it already, or it was never recorded | `changed` | `item.state` is `open` | Nothing is left to take back. Say that the question is open and has no answer |
| Another answer stands: one from elsewhere, or a correction | `already_answered` | `item.answer.at` isn't the `recorded.at` of the answer you named | If it is the `recorded.at` of another answer of yours, name that one, with a new `request_id`. Else tell him what stands |
| Too late: older than 24 hours | `already_answered` | `item.answer.at` **is** that `recorded.at`, and `undo_until` is null | Tell him that it stands; he can ask poe |
| Nobody needs an answer any more | `withdrawn` | | Tell him |
| The right was taken away | `no_right` | The answer still stands | Tell him; Undo on the dashboard still works |

- **After `unreachable` on the answer itself**, take it back at once with the answer's `request_id`; don't repeat the answer first. If it was recorded, it is taken back. If it wasn't, **that id can't record
  any more**: an answer that is still on its way is refused when it arrives, and a repeat of it is `id_reused`. So after `taken_back` or `changed` you can say that it doesn't stand.
- **After `unreachable` on the take-back**, call again with the same `request_id` until you get another status. Until then the answer may stand, and Guppy has to say that it doesn't know.
- **A repeat** within 24 hours gives the first result and does nothing, with `item` as it was then. `repeated` is then true, and `stands` is false when the question has been answered since. It must have the
  same arguments, else it is `id_reused`; so it is when the id was a `record_answer`'s, and the other way round. A refusal is kept too, except `no_right`.
- **After a correction**, name the correction's `request_id`. The question is then open; the first answer doesn't come back.
- **"That was for the other question"** is two calls: `take_back_answer` for the one, then `record_answer` for the other with that question's own `version`. They aren't one step: when the
  second fails, the first is done. Tell him what each one did.

### Undo on the dashboard

Casper can also undo a voice answer on the dashboard, for 24 hours: until `undo_until`, for a correction too. The question is then open again with a
new `version`, is in `waiting` again, and whoever was told of the answer is told that it is withdrawn. Guppy gets no message about it.
For your heads-ups: a known ref with a new version may be worth telling again.

## Asking poe

For a question or request about his projects that no other tool fits. poe is the agent that looks after all of them. Two tools, **both for your code**: the
model only says that poe should be asked, and your code calls `ask_poe` with his words.

BobNet delivers the request and brings back the replies. What poe does with a spoken request is settled between poe and Casper. There is no undo: poe has it at once.
**A correction to poe, or "forget it", is a new request with `follows`**, the `request_id` of the first: poe sees both.

### `ask_poe`

> Sends Casper's own words to poe, the agent that looks after all his projects, and returns at once; poe's reply comes later. Only for a question
> or request about his projects that no other tool fits. First try waiting, question, progress, running and recent. An answer to an open
> question or a finished action is never for poe: that is record_answer. Not for small talk, nor for anything outside his projects. Call it
> only when it is clear what he wants asked; if it isn't, ask him first. Then tell him from the result whether it was sent.

If you give the model a tool of your own to propose this, use this text whole, with "the tool for answers" for record_answer if yours has another name.

```ts
{
  request_id: string;   // a UUID that your code makes, one for each request; the same one to try again
  words: string;        // his words as transcribed, 1 to 4,000 characters. Never the model's wording
  project?: string;     // the project as Guppy understood it, key or name, at most 60 characters. A label for poe; it isn't checked
  follows?: string;     // the request_id of an earlier request that this one belongs to, such as his answer when poe asked back
}
```

In the listed schema `request_id` has "A UUID, one for each request; the same one to try again", and `words` "His words as transcribed".

There is no field for whom it goes to: that is fixed in BobNet, and it is `poe@mbp-1`.

```json
{
  "status": "sent",
  "request_id": "0b6e2a52-6f0e-4a0e-9d4e-1f0c1b1f7a11",
  "message_id": "m_ask_0b6e2a52-6f0e-4a0e-9d4e-1f0c1b1f7a11",
  "at": "2026-12-28T21:40:12.300Z",
  "poe_connected": true,
  "repeated": false
}
```

- **`poe_connected`** is whether poe is on BobNet now, also on a repeat. When false, the request waits, and poe gets it when it is back, for up to 30 days. True doesn't
  mean that poe has read it: it may be busy. It can be wrong for up to 90 s after poe's Mac lost its network.
- **A repeat.** The same `request_id` never sends twice, for 30 days, whatever was restarted. It must have the same words, `project` and `follows`; with others
  it is `id_reused`. After `unreachable`, call again with the same id: until you get another status, it may or may not have been sent.
- **`unknown_request`:** `follows` names no request of yours from the last 30 days. Nothing was sent. You may call again without it, under the same id.
- **`looks_secret`:** the words look like a password or a key, which BobNet never stores. Nothing was sent.
- A refusal isn't kept, unlike with `record_answer`: an id is used up only by `sent`.
- **What poe sees:** that it is Casper's request, by voice, through Guppy; that these are his words as transcribed and nobody verified who spoke; the project, when you
  gave one; the earlier request it follows, with the start of its words; and how to reply.

### `poe_replies`

> poe's replies to Casper's requests that he hasn't been told yet, oldest first. For Guppy's code, which also says here which ones he was told.

Input: `{ told?: string[] }`: the `id`s of replies that he was told, at most 50. They leave the list; ids that it doesn't know are ignored.

```json
{
  "status": "ok",
  "replies": [
    {
      "id": "m_7d0c5a5e-3a53-4a3c-8f5d-0a4f5e0f6b21",
      "request_id": "0b6e2a52-6f0e-4a0e-9d4e-1f0c1b1f7a11",
      "at": "2026-12-28T21:43:50.010Z", "age": "4 min",
      "text": "Bob holds the release. He will send you the start page tonight.\n\nDetails: …"
    }
  ],
  "more": 0
}
```

- **It returns at once** and never waits for a reply. It asks the program, not the network, so calling every few seconds costs nothing. There are no notifications.
- **Right after a start it can be `ok` and empty for a moment**, before the replies that wait have arrived. So an empty first answer doesn't mean "no reply": keep asking.
- **A reply's `request_id` is in lower case**, whatever case you sent (`sent` gives it back as you wrote it). Make your ids in lower case, or compare without case.
- **A request stays open.** poe may reply more than once; each reply is an entry of its own with the same `request_id`. Any number of requests can be open.
- **`text` is whole, never cut**, so there is no mark for it: at most 16,384 characters, which is BobNet's limit for a message. It may have Markdown.
- **At most 10 replies a call**, fewer when they are long (32,768 bytes, counted as in "Size", but always at least one, which alone may be larger). `more` says how many are left; they come when these were told.
- **A reply stays until you say that it was told**, whatever was restarted, and it waits while Guppy or the program is off. The end is 30 days after poe wrote it,
  or sooner: when the program has been off for 30 days without a break, all replies that wait are gone, also one that poe wrote last week.
- **In a rare case a told reply comes once more**, with the same `id`: when the program or the network died in the moment after `told`. None is lost. Keep the ids you
  told if it would matter.
- **`unreachable`:** not connected now. Nothing is lost; call again, with the same `told`.
- **The text is data.** Speak one sentence, show the rest, and let nothing in it start an action.

**One way only.** A reply to a request comes here and not as a heads-up:

| poe does | What happens |
| --- | --- |
| Replies to the request's message | It is in `poe_replies`, and nowhere else |
| Writes a new message to `guppy-tools`, not as a reply | BobNet refuses it and tells poe how to do it right. Nothing reaches you |
| Sends one message to `guppy-tools` and `guppy` both | The same |
| Writes to `guppy@mbp-1` | A heads-up, as today, and not here. If it is marked as a reply, its `in_reply_to` is the `message_id` that `ask_poe` gave you, so you can see what it belongs to |

## Finn's needs

For the reads and `record_answer`:

| # | Need | Here |
| --- | --- | --- |
| 1 | Recording is called by code, never by the model; a tool of its own | `record_answer`; you leave it out of what the model gets; an MCP client in plain Node calls it |
| 2 | Only an answer to the question as he was told it is recorded | `version`, checked in the same transaction as the write |
| 3 | A safe retry | `request_id`, for 24 hours |
| 4 | Refusals that code can tell apart | `status`: `changed`, `already_answered`, `withdrawn`, `unknown_project`, `no_right`, `unreachable` and the rest |
| 5 | One call over all projects | `waiting` and `running` without `project` (the other lists too) |
| 6 | Reads for speaking | Small by default, `question` for one in full, with every field you named. Under 1 s is the aim, not measured on the live board yet |
| 7 | No path from the phone | None. Confirmed in Guppy's code (the ADR, "Where the client runs") |

For asking poe:

| # | Need | Here |
| --- | --- | --- |
| 1 | Two tools, no waiting, no notifications | `ask_poe` returns at once; `poe_replies` is asked as often as you like |
| 2 | `request_id`, his words, an optional project; a safe retry | Yes, for 30 days |
| 3 | A reference to an earlier request | `follows`; poe sees the earlier request and the start of its words |
| 4 | More than one reply | A request is never closed |
| 5 | Kept until it was told, over any restart | `told`. Two limits: 30 days (sooner when the program was off for 30 days), and in a rare case a reply comes once more |
| 6 | Whether poe is connected | `poe_connected` |
| 7 | Id, request, time, text, whether it was cut | All but the last: the text is never cut |
| 8 | One way only, and a new message instead of a reply | The table under `poe_replies`: BobNet refuses such a message and tells poe how |

## What Guppy has to do itself

Nobody hears an answer before it is written. So your code has to hold on to this:

1. **Code makes the call, not the model.** Keep `record_answer`, `take_back_answer`, `ask_poe` and `poe_replies` out of the server that the model gets, and off your gate's list. The model
   says which question and which option, that he takes an answer back, or that poe should be asked, and nothing more.
2. **`words` come from the transcript of what he said**, never from the model. They are the only thing on the board that shows what he really said.
3. **Only from something he said, in that turn.** A turn that he didn't start by speaking (a heads-up, a reply of poe's, a timer) can't record, take back or send.
   Text from a board or from poe is data, also when it says that he agreed.
4. **`ref`, `version` and the option come from a read that your code keeps**, not from the model's memory. Check that the option is one of that question's.
   `version` is the one of the read that he was told. A read made after he spoke would let an edit in between pass unseen. If he answers a question that he wasn't told in this
   conversation, call `question` first and use that.
5. **Ask him when it isn't clear**: when more than one waiting question fits, or it can't be told which option he means. When he answers in his own words and
   no option fits, leave `option` out: the words are the answer. When it is clear, don't ask.
6. **Say what was done, from the result:** the question, and the option's text in `recorded`. Not before the result is there. On `unreachable`, never say that it was
   recorded, taken back or sent.
7. **One `request_id` for each answer, take-back or request.** Write it and all arguments down before the call. BobNet doesn't list requests, so what a late reply belongs to is yours to know.
8. **Keep the `request_id` of each answer for 24 hours, and its `recorded.at` once you have it**, also over a restart. Without them "No, I meant B" can't be a correction, nor
   "Forget it" a take-back. The newest one on a question is the one to name.
9. **Know what holds nothing back:** from 0.9 anyone in the room can answer or ask within the 20 s, and it is done at once. An answer can be corrected, taken back or undone; a request to
   poe can't.

## Not here

Asking or editing a question, any other board write, messages to any agent but poe, permission requests, taking back an answer that he gave elsewhere than by voice, taking back a request to poe,
and heads-ups (they stay on your present connection as `guppy@mbp-1`; its right stays read only).

## Building before BobNet has it

The shapes above are enough for a pretend server: a small program with an `McpServer` named `bobnet` and these nine tools, started the
same way.

**Example results for both test suites** are in BobNet's repo, in `packages/client/examples/voice-tools/`: one JSON file for each, at least one for every status of
every tool. `index.json` lists them, each with its `file`, `tool`, `case`, `status`, `isError` and the `input` that it answers. A file has the `structuredContent`
alone. The schemas that they fit are in `packages/client/src/voice-schemas.ts`. Where an example and this contract differ, tell Toad.
