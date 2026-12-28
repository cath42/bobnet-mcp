# BobNet's MCP tools for a voice agent: the contract

Toad, 2026-12-28, for BOB-365. Draft 1: proposed, nothing is built. For Finn (GUP-3) to build against without
reading anything else. Why it is so: `library/decisions/0023-mcp-tools-for-a-voice-agent.md`.

## In short

- One MCP server, `bobnet`, with **five tools that read and one that writes**: `waiting`, `question`, `progress`,
  `running`, `recent`, and `record_answer`.
- It is BobNet's code, in BobNet's client package, and runs **inside Guppy's brain**, on the BobNet connection that
  the brain already has as `guppy@mbp-1`. No new process, port, address or credential.
- `record_answer` is for your code, never for the model. You can leave it out of the server that the model gets.
- Every result has a `status`. Your code decides on that word, never on a sentence.

## Getting it

```ts
import { createVoiceTools } from "@bobnet/client/voice-tools";

// What the model gets: reads only. record_answer isn't listed, and a call to it fails.
const reads = createVoiceTools({ connection, name: "guppy", write: false });
// What your code gets.
const all = createVoiceTools({ connection, name: "guppy", write: true });
```

- `connection` is the `BrokerConnection` you have, `name` the name you registered on it. The module never registers,
  never reads settings or the Keychain, and never closes the connection.
- Each call returns a new `McpServer` (`@modelcontextprotocol/sdk`). One instance serves one MCP client.
- **For the model:** `mcpServers: { bobnet: { type: "sdk", name: "bobnet", instance: reads } }`. The full names are then
  `mcp__bobnet__waiting` and so on, for your gate's list.
- **For your code:** an MCP `Client` from the same SDK, joined with `InMemoryTransport.createLinkedPair()`, then
  `client.callTool({ name: "record_answer", arguments: { ... } })`.
- `vendor/bobnet.sh` must also copy the new file and its export, and keep `@modelcontextprotocol/sdk` and `zod` in the
  client's dependencies. The brain must end up with one copy of the MCP SDK (today it has 1.32.3 and BobNet 1.32.2;
  BobNet asks for `^1.32.0`).
- MCP revision: both ends use the same SDK, which speaks 2025-11-25. The newest revision is 2026-07-28. It doesn't
  matter in-process, and nothing here uses a feature that differs between the two.

## Rules for every tool

- **Project:** its key (`helix`, `bobnet`), in lower case. Left out, a read covers every project Guppy may read.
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
| `no_right` | all | Guppy may not read this project, or may not record on it | Tell him; don't try again |
| `unreachable` | all | BobNet didn't answer in time. **For `record_answer`: it may have been recorded** | Call again with the same `request_id` |
| `id_reused` | record | That `request_id` was used for another answer. Nothing was recorded now | A bug on your side |
| `not_supported` | all | The broker is older than these tools | |
| `failed` | all | Anything else; `message` says what | |

Every status but `ok` and `recorded` has a `message`: one plain English sentence, for a log or as help to the model.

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
  "via": "voice" | "dashboard" | "conversation", "undo_until": "…" | null }`.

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
}
```

Result when it worked:

```json
{
  "status": "recorded",
  "recorded": {
    "project": "helix", "ref": "Q-412", "kind": "question",
    "option": "A", "option_text": "The guided tour", "words": "The tour, but keep it short.",
    "at": "2026-12-28T21:14:03.120Z", "via": "voice", "by": "guppy@mbp-1"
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
- Whoever asked and the project's lead get a message that Casper answered, by voice, through `guppy@mbp-1`.

**A question that isn't as you read it back.** `version` changes with every edit, answer and undo. Another one than the
present: nothing is recorded, and `status` says which (`changed`, `already_answered`, `withdrawn`). `item` then holds the
question as it is now, in `question`'s shape.

**A repeat.** The same `request_id` within 24 hours gives the first result and records nothing, also after Guppy was
restarted. `repeated` is then true. `stands` is false when he has undone that answer since: say so, and don't record it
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
| 1 | Recording is called by code, never by the model; a tool of its own | `record_answer`; `write: false` leaves it out of the model's server; an MCP client in plain Node calls it |
| 2 | Only what was read back is recorded | `version`, checked in the same transaction as the write |
| 3 | A safe retry | `request_id`, for 24 hours |
| 4 | Refusals that code can tell apart | `status`: `changed`, `already_answered`, `withdrawn`, `no_right`, `unreachable` and the rest |
| 5 | One call over all projects | `waiting` and `running` without `project` (the other lists too) |
| 6 | Reads for speaking | Small by default, `question` for one in full, with every field you named. Under 1 s is the aim, not measured yet |
| 7 | No path from the phone | None. Confirmed in Guppy's code (the ADR, "Where the client runs") |

## What Guppy has to do itself

1. **Build the read-back from data, not from the model's words:** your code calls `question` and uses its `text`, `options`
   and `version`. A model that got a wrong idea from a board text then can't make him confirm something else.
2. Match his "yes" to that one read-back, and make `request_id` at that moment.
3. Decide whether a decision may start on a locked phone. Today anyone near it may ask Guppy (Q-21).

## Not here

Asking or editing a question, any other board write, messages to agents, permission requests, undo by voice, and heads-ups
(they stay on your present connection).

## Building before BobNet has it

The shapes above are enough for a pretend server: an `McpServer` named `bobnet` with these six tools. BobNet's module will
come with example results as JSON for both test suites.
