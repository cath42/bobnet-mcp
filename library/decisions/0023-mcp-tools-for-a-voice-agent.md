---
status: proposed
date: 2026-12-28
decision-makers: [Casper, Toad]
feature: BOB-365
---
# MCP tools for a voice agent: they run in the agent's own process, and answering is a right of its own

- **Status:** proposed (Toad, 2026-12-28), for BOB-365 (session `BOB-365 design 1`). Three calls are Casper's: §4 (the
  credential), §5 (voice answers as rulings) and how long he can undo (§3). Nothing is built before he approves the scope.
- **The tools' contract** is `architecture/bob365/tool-contract.md`: names, inputs, results, errors, limits.
- **It extends** ADR 0001 (§4 callers, §5 rights, §7 answers, §12 keys), 0009 (answer notices) and 0018 (rulings).
- Line numbers: BobNet at `1e1716c`, paths under `packages/`; Guppy at `e2e3d69`, paths under its repo.

## Context

Casper wants to ask Guppy how his projects stand and to answer board questions by voice. Guppy may reach a system only
through MCP tools that the system exposes (his words are in BOB-440).

**Where the client runs: on the Mac, also when he talks on the phone.** Finn's need 7 holds in the code:

- `brain/src/main.ts:39` makes the one Claude session, `:41` the one line to it, and `:45` gives that line to the phone.
- A phone's question goes to it at `brain/src/phone/questions.ts:53`. The phone sends text and gets text through Guppy's relay
  (`docs/design/build-56-phone.md`, "The messages"; `:24`, "The Mac stays the brain").
- `brain/src/claude.ts:45-63` starts the Claude CLI on the Mac, with its MCP servers (`:55`, none today). Neither the app nor
  the relay has an MCP client: a search finds the word only in two test files of the app.

So the tools need not be reachable from outside.

**What BobNet has today:**

- The brain holds a connection as `guppy@mbp-1` (`brain/src/bobnet.ts`). Its types let only `register`, `ack`, and the reads
  `projects` and `waits` through. Its rule on this project's board is `read` and nothing else.
- **A name is held by one connection.** Another one that registers it gets `name_in_use` while the holder is alive
  (`broker/src/broker.ts:247-252`). A separate program can't be `guppy` beside the brain.
- `record_answer` needs the `questions` flag (`broker/src/board/store.ts:3020`), which also lets an agent ask, withdraw others'
  questions, and cite Casper's words as a ruling (`:2296`). It always writes `conversation` (`:3028`).
- **Undo** takes back only the owner's own dashboard act, for two minutes (`store.ts:3111`, `:3122`). The page knows what can
  be undone only from its own reply (`broker/public/app.js:1593`), so a reload loses the button.
- A write with a key is made once in 24 hours, and its repeat gets the first reply (`store.ts:1804`). The client makes that key
  itself for each call (`client/src/connection.ts:145`), so it doesn't cover a retry by the caller.
- "Answered from here today" reads only dashboard answers (`store.ts:701`).

## Options

**Where the endpoint lives:**

| Option | For | Against |
|---|---|---|
| **A. In the agent's process**, a module of the client package (chosen) | No new process, port, name, credential or way in. It is `guppy@mbp-1`. A change to a text needs no deploy | Guppy takes a new copy of the client for each change to the tools. The calls run on the connection Guppy has |
| B. A program that Guppy starts (stdio) | A plain, separate endpoint | It can't have the name `guppy`, so a second identity with rights of its own. It reads the Keychain a second time. One more process on an 8 GB Mac |
| C. `/v1/mcp` on the broker (HTTP) | Nothing to copy, any agent anywhere | A new path on the public address, behind Access. Access says only which laptop calls, so the agent's name would be the caller's word: worse than today, unless each agent has a token. A deploy, which drops every connection, for each change of a text. The 2026-07-28 revision removed the handshake, and a client and a server that each know only one of the two eras can't talk |
| D. On the supervisor's MCP port | It exists | That server spawns and stops workers. Its token must not go to Guppy |

**The right:** give Guppy `questions` (too much, see Context); check for the name `guppy` in code (a second authority beside the
rules, refused before in ADR 0003's BOB-122 addendum); a value of its own in the rules (chosen).

**Storing "by voice":** a third value of `answered_via`. SQLite can't change its CHECK in place, and five tables refer to
`questions`, so the table would have to be made again under foreign keys. It would also stop the nightly backup: a supervisor from
before it refuses a document with a value it doesn't know (`supervisor/src/board-backup.ts:87`). A new column has neither problem.

## Decision

### 1. The tools are a module of the client package, run by the agent

- `client/src/voice-tools.ts`, exported as `@bobnet/client/voice-tools`: `createVoiceTools({ connection, name, write })`
  returns an `McpServer` with the contract's tools, on a `BrokerConnection` the agent already has. With `write: false` the
  writing tool isn't there at all.
- The tools need only a function that runs a board operation. So a second agent on a laptop can get them from a small stdio
  program under its own name, and one off the laptops from an HTTP route with its own token (option C), with the same
  contract. Neither is built now.
- **No new way in from the internet.** Nothing listens anywhere that didn't before.
- **BOB-365's AC 6** says "through the MCP tools BobNet exposes, never a private connection". Every read and answer is an MCP call
  to BobNet's server. Under it, BobNet's module uses the connection that Guppy has for heads-ups. If that isn't what Peach
  means by AC 6, the answer is option B, with its second identity.

### 2. Reads and the write

- **Reads** are made from operations that exist (`waits`, `get`, `overview`, `list`, `status`), cut to the contract's sizes in the
  module. Three fields are added, all optional for an older reader:
  - `version` on a wait and on a question: the newest event on it that isn't a `keep`, as a number.
  - `running` on an overview row: its runs without an end (agent, role, laptop, session, start). Today only the laptops' reports say
    it, and those go to the owner alone.
  - `via` and `undo: { seq, until }` on `waits.answered`, which then lists voice answers too.
- **The write** is a new operation, `answer_by_voice { project, ref, key?, words, version }`. `record_answer` stays as it is, so
  neither right can write the other's kind of answer. In one transaction it checks the right, that the question is open, the version and
  the option, then writes the answer, its event and its notice.
- **A refusal that code must tell apart is a result**, not an error: `outcome` is `recorded`, `changed`, `already_answered`,
  `withdrawn`, `unknown_ref` or `unknown_option`, with the question as it is now. A missing right stays the error `forbidden`.
  The error frame doesn't change.
- **A retry:** `BrokerConnection.boardOp` takes an optional key, and the tool passes Guppy's `request_id`. The board's own once-per-key
  rule does the rest. For this operation a repeat also says `repeated`, and `stands`: whether the answer is still the last word on
  that question. The module compares the reply with what was sent, and answers `id_reused` when they differ.
- A tool answers within 8 s, whatever the connection does (a board operation may wait for 60 s by itself). A write without an answer
  is `unreachable`, which says that it may have been recorded.

### 3. The right, and what it writes

- **`grants.answers`**: `none` (the default), `record`, or `rule` (§5). `record` allows `answer_by_voice` on that project and nothing
  else; it needs `read` as well. An admin sets it as any rule (`board_grants`), per agent, laptop and project, and takes it away the same
  way. The rules are read at each call, so the next one is refused.
- A `grant` that doesn't say `answers` leaves it as it is: an older client, or the dashboard's admin switch (`app.js:3560`), must
  not take it away unseen.
- **`questions.voice`**: null, `record` or `rule`: the right that the answer was made with, as it was then. A read says `via: "voice"`
  when it is set. The old column holds `conversation`, which is what an older reader sees.
- **How it reads:** the history has Guppy as the actor and `answered_via: voice`. The notice says "Casper answered Q-412 (helix), by
  voice, through guppy@mbp-1: …". The dashboard shows "by voice, through Guppy".
- **Undo:** `undo` also takes an `answer_by_voice` event, for the owner alone. The question opens again, and whoever was told hears
  that it is withdrawn, as today. The broker says until when, so the button is there on any device and after a reload.
- **How long is Casper's call.** Peach's scope has two minutes, as for his own. I recommend **24 hours for voice answers**: he speaks
  away from the dashboard, and he finds a misheard word when the work shows it. The cost: BOB-262 comes into this release, because a
  criterion ticked on an answer that was undone later must show what he had said. The undo's notice then also names the criteria
  ticked on it; they stay ticked until somebody unticks them.
- **What this right doesn't reach.** Two things are open to every agent on BobNet, on the wire: a capture into a triage list (ADR 0001
  §12) and a message. The MCP tools offer neither, and Guppy's own code sends neither. But the broker wouldn't refuse them, so
  **AC 3's "or message an agent" can be shown for the tools, not for the broker.** Finn's "ask poe" on the present connection
  relies on that.
- **Room for BOB-380:** `read` and `answers` are its first two levels. Ask and instruct would be further columns beside them, each
  with its own operation. Nothing here has to change for them.

### 4. The credential: Casper's call

**Does Q-13 A cover it?** Partly. It let Guppy read and use this Mac's credential, for a connection that only listened (Guppy's
`docs/design/build-4-heads-ups.md:151`, `brain/README.md:120`). His Q-3 B let it record decisions by voice. Together they
allow the use. Neither told him what follows. (I may not read guppy's board, so I have Q-13 from Guppy's files and from Mario.)

**What the broker can prove about a call:** that it comes from something that holds mbp-1's token (`broker/src/auth.ts:62-68`), and that
this connection holds the name `guppy` now (`broker.ts:815`).

**What it can't:** that it is Guppy's program, that Casper spoke, that the read-back was made, or that the words are his.

**What stops another program on this Mac from answering as Guppy today:** only that the name is taken while Guppy runs. When Guppy is
stopped, or silent for 90 seconds, any program that has the credential can take the name, and with the right it can answer.

**It isn't a new kind of hole, and that matters for the choice.** The same program can do more today, at times:

- `poe@mbp-1` is admin on every project and connects by itself, as Guppy does. While poe isn't connected, its name is free, and an
  admin can give itself any right.
- Peach and Mario hold `questions`: an answer they record as his words counts as a ruling. The supervisor holds its roles' names, idle
  ones too (`supervisor/src/supervisor.ts:912`), so these are free only while the supervisor is stopped or cut off.

Workers are kept from it: the sandbox closes BobNet's settings folder to them (`supervisor/src/worker.ts:275`), and their
environment has no credential (`:664`). I didn't check whether a sandboxed worker can reach the Keychain itself, nor which programs macOS
lets read these items without asking.

| Option | Stops | Doesn't stop | Cost |
|---|---|---|---|
| **1. The Mac's credential (recommended)** | Nothing more than today | A program running as Casper with the credential | None. Every voice answer is on the dashboard, with undo, and in a message to the lead |
| 2. A token of Guppy's own | Another program with only the Mac's credential from taking the name `guppy` | The same program from being poe while poe isn't connected, or Peach or Mario while the supervisor is stopped; one that can read Guppy's token too | Casper makes one token in Cloudflare and stores it on the Mac; one broker secret; a small task in the broker (a token bound to one name, that name refused to others) and one in Guppy. If the token expires, Guppy stops until it is renewed |
| 3. Option 2 for every name that may speak for him | A program with only the Mac's credential from speaking for him at all | A program that can read those tokens too | A release of its own: a token or a pin for each such name, the supervisor's roles, and poe, which runs outside it |

**My recommendation is 1, with option 3 as a backlog item.** Option 2 locks Guppy's door while poe's, which opens more, stays as it is.
If he wants more than 1, poe's name is the first to bind to a token, and Guppy's comes with it.

### 5. Does a voice answer count as a ruling? Casper's call

Casper said on 2026-12-25: "if Gubby has proper authoritzation then then answer would be yes". The question is what that is.

| Option | Means | Cost |
|---|---|---|
| A. Every voice answer counts | `record` is enough | Whoever speaks near an open microphone can accept work. Today that includes a locked phone (Guppy's Q-21, A) |
| **B. A level of its own (recommended)** | With `rule`, an answer counts; with `record` it is refused as a ruling, and the refusal says why. Per project | Almost nothing: a value in the column that §3 adds, and one check in `cited` (`store.ts:2299`) |
| C. Never | He accepts on the dashboard or in a conversation | A question that he answered by voice has to be asked again to serve as a ruling |

**I recommend B, with `rule` given once a decision can't start on a locked phone** (Finn's to build), and `record` until then. The
authorisation is then a thing Casper gave, per project, that shows in the rules and can be taken away. What an answer counts for is fixed
when it is made: taking `rule` away later doesn't undo an earlier ruling, and giving it doesn't raise an earlier answer.

A limit to know: a lead or PO with `questions` may also cite his words as text, with where and when (ADR 0018). The board
can't tell that such a text came from a voice answer. The refusal says not to do that; nothing enforces it.

### 6. What could go wrong, and what a test must prove

| Who or what | Could | Held by |
|---|---|---|
| Somebody near the microphone | Answer for him, read-back and all | Nothing in BobNet. He took this risk (Q-3 B). Undo, "by voice" on it, the message to the lead |
| A confused model | Answer the wrong question, or make up words | It has no writing tool. Guppy's code reads back from `question`, not from the model's words |
| A text on a board, written to steer the model | Make Guppy say something false | It can't record: same as above. It could still mislead him, so the read-back must hold the option's real text |
| A bad connection, a retry, a restart | Record twice, or claim that it failed when it didn't | `request_id`; `unreachable` says "may have been recorded" |
| An edit between the read and the yes | Record a yes to another question | `version`, checked in the write's transaction |
| A program with the Mac's credential | Answer as Guppy, or as others already today | §4 |

Tests:

1. With `record` on project X: `answer_by_voice` works there, and is refused on project Y and with `read` alone.
2. The same agent is refused `ask`, `edit_question`, `withdraw`, `keep`, `record_answer`, `create`, `update`, `criteria`, `grant` and `undo`.
3. After the right is taken away, the next call (with a new id) is refused. A `grant` without `answers` doesn't take it away.
4. The same id twice, also over a new connection: one event, one notice, the same result. The same id for another answer: `id_reused`.
5. Edited, answered, withdrawn, or answered and undone after the read: nothing is written, and the status is the right one.
6. Undo of a voice answer by the owner, by nobody else, not after its time; the lead and the asker hear it; a second undo is refused.
7. A Casper-gated criterion: refused with a `record` answer, ticked with a `rule` answer, and as it was after the right changes.
8. With `write: false`, `record_answer` is neither listed nor callable.
9. A board with a voice answer, exported and imported, keeps it; the present backup check takes the document.
10. Every result fits its schema, refusals too (the SDK's client checks both), and its size limit, on a board with long texts.

### 7. What changes, where

| Part | Change |
|---|---|
| Broker, `board/schema.ts` | **Migration 14**: `ALTER TABLE grants ADD COLUMN answers` and `ALTER TABLE questions ADD COLUMN voice`, each with its CHECK. No table is made again |
| Broker, `board/rules.ts` | The `answers` check, and who may, for the refusal |
| Broker, `board/store.ts` | `answer_by_voice`; `undo`; `cited`; `grant`, `revoke` and `grants`; `waits` and `overview`; the question record; the repeat of a key |
| Broker, `broker.ts` | `NOTICE_OPS` (`:57`) gets the new operation |
| Broker, `board/export.ts` | Both columns out and in |
| Broker, `public/app.js` | "By voice, through Guppy"; undo from the broker's word; the list's title "Answered today" |
| Protocol | The operation and its result; `answers` on a grant; `version`, `running`, `via`, `undo`; both columns in the export, optional |
| Client | `voice-tools.ts`; `boardOp`'s optional key; `board_grants`' description |
| Supervisor | `boardAnswerText` (`supervisor.ts:5180`) says "by voice". No new behaviour |

**Order live:** the broker's deploy, a release tag, Guppy's new copy of the client, the right on the first project.
**A supervisor release isn't needed for it to work.** An older one takes the notice (`via` is a free string, `protocol/src/remote.ts:259`),
the backup document and a `board_grants` with `answers` (the tool sends what it got, `client/src/board-tools.ts:63`). Until it
restarts, poe's message says "Casper (recorded by guppy@mbp-1) answered" without "by voice". AC 2 names the notice, so the restart
belongs to the release, but nothing waits for it.

## Consequences

- Guppy answers with a right that can do one thing, per project, and BobNet gets no new address, process or secret.
- A change to the tools reaches Guppy with a new copy of the client. Finn has a script for that. An old copy goes on working, because the
  protocol only grows.
- `guppy@mbp-1` becomes a name that speaks for Casper. Whoever may register names on this Mac matters a little more than before (§4).
- One more kind of answer exists, so each new reader of answers has to say what it does with it.
- After this is accepted and built, `library/data-model.dbml`, the `.c4` model (Guppy isn't in it) and use case 0003 follow.

## Sources

MCP, read 2026-12-28 through a helper that quoted the pages: https://modelcontextprotocol.io/specification/2026-07-28/changelog,
https://modelcontextprotocol.io/specification/2026-07-28/server/tools, `/schema`, `/basic/transports` and `/basic/versioning`. The
four hints and their defaults still stand; a client must not trust them from a server it doesn't trust; custom transports are allowed;
there is no key for a safe retry, so `request_id` is ours. The SDK here is 1.32.2 and speaks 2025-11-25 at most (`dist/esm/types.js:2`).
Its client checks structured content also on an error result (`client/index.js`, `callTool`); the specification doesn't say.
