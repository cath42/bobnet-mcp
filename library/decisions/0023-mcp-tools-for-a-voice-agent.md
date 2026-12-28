---
status: proposed
date: 2026-12-28
decision-makers: [Casper, Toad]
feature: BOB-365
---
# MCP tools for a voice agent: a program of BobNet's that the agent starts, and answering is a right of its own

- **Status:** proposed (Toad, 2026-12-28; draft 2 the same day), for BOB-365 (session `BOB-365 design 1`). Three calls are Casper's:
  §5 (the credential), §6 (voice answers as rulings) and how long he can undo (§4). Nothing is built before he approves the scope.
- **Draft 2** carries Mario's rulings after Finn's reply (`lead/bob365/rulings-1.md`): the tools are a program that Guppy starts, with
  a name of its own. Draft 1 had them inside Guppy's brain.
- **The tools' contract** is `architecture/bob365/tool-contract.md`: names, inputs, results, errors, limits.
- **It extends** ADR 0001 (§4 callers, §5 rights, §7 answers, §12 keys), 0008 (§1, the `current` link), 0009 (answer notices) and
  0018 (rulings).
- Line numbers: BobNet at `1e1716c`, paths under `packages/`; Guppy at `e2e3d69`, paths under its repo.

## Context

Casper wants to ask Guppy how his projects stand and to answer board questions by voice. Guppy may reach a system only
through MCP tools that the system exposes (his words are in BOB-440).

**Guppy is to be a plain MCP client of every system** (Casper, 2026-12-27). Guppy's GUP-5 makes a server an entry in its settings, and
BobNet is to be the first entry, not a special case.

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
- **Anyone may message any registered name** (`broker.ts:318`), and a broadcast goes to every one (`:351`).
- **An installed release has one stable path**, `<root>/current`, which an upgrade switches (ADR 0008 §1;
  `supervisor/src/upgrade.ts:330`). A release is the whole repo with its dependencies (`:197`), `packages/client` too, and no install
  is ever removed. Node runs the TypeScript files directly, as the supervisor's plist does. Nothing puts the client on a `PATH`.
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
| A. In the agent's process, a module of the client package (draft 1) | No new process, name or read of the credential | Guppy takes a new copy of the client for each change to the tools. BobNet is a special case in Guppy, where every other system is an entry in its settings |
| **B. A program of BobNet's that Guppy starts, over stdio (chosen)** | An entry in Guppy's settings, like any server to come. A BobNet release brings new tools, and Guppy copies nothing for them. The broker can hold the new name to these tools alone (§2) | A second name, a second read of the credential, one more process on an 8 GB Mac. A change to a text needs a release |
| C. `/v1/mcp` on the broker (HTTP) | Nothing to install, any agent anywhere | A new path on the public address, behind Access. Access says only which laptop calls, so the agent's name would be the caller's word, unless each agent has a token. A deploy, which drops every connection, for each change of a text. The 2026-07-28 revision removed the handshake, and a client and a server that each know only one of the two eras can't talk |
| D. On the supervisor's MCP port | It exists | That server spawns and stops workers. Its token must not go to Guppy |

**Keeping the second name out of the messages:** leave it alone (a message to it would be reported as delivered, and nobody would ever
read it); let the program answer each message (more code, and still an address that looks alive); say at `register` what it is, and let
the broker refuse (chosen: one field, and the feature has a broker deploy anyway).

**The right:** give Guppy `questions` (too much, see Context); check for the name in code (a second authority beside the
rules, refused before in ADR 0003's BOB-122 addendum); a value of its own in the rules (chosen).

**Storing "by voice":** a third value of `answered_via`. SQLite can't change its CHECK in place, and five tables refer to
`questions`, so the table would have to be made again under foreign keys. It would also stop the nightly backup: a supervisor from
before it refuses a document with a value it doesn't know (`supervisor/src/board-backup.ts:87`). A new column has neither problem.

## Decision

### 1. The program, and how it lives

- **It is `client/src/tools.ts`**, a small new program beside `bin.ts`, with the six tools in `client/src/voice-tools.ts`. Guppy starts
  `node <root>/current/packages/client/src/tools.ts --for Guppy`, with the node that runs the brain (both need 24 or newer) and
  `<root>` = `~/.local/share/bobnet`. That path is part of the contract: a release may not move the file.
- **An upgrade reaches it by itself.** Node resolves the link at the start, so a running program stays whole on its own release. Once a
  minute it looks whether `current` leads to another one. If so, and no call is running, it ends with 0. Guppy starts a server that has
  ended, and so gets the new one. The supervisor needn't tell anyone.
- **It reads** BobNet's settings on this Mac and the credential they name, with the client's own `loadConfig`, once, after Guppy has
  initialized it. The read is off the main thread, because macOS may ask Casper and block it. It writes no file. It logs to stderr, and
  never a question, an answer or a credential.
- **BobNet away:** it starts, initializes and lists its tools all the same. The connection comes back by itself. Each call answers
  within 8 s, `unreachable` if need be. For that BOB-416 must come with it: today the client never gives up a connection that went
  silent. Guppy works around this for its own connection; this program would need the same.
- **Back within 2 minutes** of the network's return, after a connection that went silent (network changed, Mac slept), without a
  restart. Finn's one condition for the contract (`m_e443cda7`). BOB-416 has two parts for it:
  1. A missing pong counts the connection as lost at once. Today `client/src/connection.ts:348` calls `ws.close(4000)` and waits
     for a close event that a dead network doesn't bring.
  2. An attempt with no `welcome` within 15 s is given up the same way. Today `connect()` (`:217`) sets no limit and pings start
     only at `welcome` (`:279`), so an attempt that goes silent can hold the client long, or for good.

  Then: a silence is noticed within 40 s (a ping every 30 s, 10 s for the pong, `:19-20`); the pause between attempts is 30 s at
  most (`:23`, `:310`). So the worst is about 40 s when the loss wasn't noticed yet, and 45 s (15 + 30) when an attempt was
  under way as the network came back, each plus the connect itself. The name doesn't add to it: a reconnect sends the same
  `instance` (`:84`, `:283`), and the broker lets it take over at once (`broker/src/broker.ts:249`). A program started again has
  another, and waits until the old socket has been silent for 90 s (`:41`, `:875`), trying every 5 s: still within the limit.
- **stdin closed:** it closes its connection and ends, whatever is running. Guppy's death closes the pipe too. A write that was
  on its way may be on the board; the retry finds out.
- **The name taken:** it stays up, tries again every 5 s, and answers `unreachable` with `reason: "name_taken"`. After a clean end the
  name is free at once. After a lost network a program **started again** can wait 90 s; a running one takes its own name back.
- **One client, one process.** The brain has the only client, hands the model the reads, and calls `record_answer` from its code alone.
  So there is no variant without the write any more: Guppy's gate is what keeps it from the model.
- **No new way in from the internet**, and no port: it listens only on its own stdin.
- **BOB-365's AC 6 holds as written:** every read and answer goes through a separate MCP server of BobNet's.
- An agent off this Mac is a later matter. The tools need only a function that runs a board operation, so option C can take them over.

**Tried on this Mac**, with small scripts and today's client: a program started through a link sees it move (`process.argv[1]` keeps the
link, `import.meta.url` has the real path); a child over real pipes ended within 0.4 s of its stdin closing, and also when its parent was
killed; today's client with the MCP SDK loaded, connected to nothing, took 47 MB. The build measures the real program after a day. The aim
is under 100 MB.

### 2. The second name

- **`guppy-tools@mbp-1`**, which the program makes from `--for Guppy`. The rule with the right to answer is this name's.
- **`register` takes an optional `tools_for`** (`Guppy`, spelled as it is to be shown). The broker keeps it with the peer, and
  - refuses a `send` to it: `unknown_peer`, "guppy-tools@mbp-1 runs BobNet's tools for Guppy and takes no messages";
  - leaves it out of broadcasts, and tells no agent when it comes or goes. The dashboard still hears it;
  - **takes nothing from it but board reads and `answer_by_voice`.** A message, a broadcast, an update, a capture or any other write is
    `forbidden`, whatever its rule says. So AC 3's "or message an agent" can be shown at the broker, which draft 1 couldn't.
- **`answer_by_voice` is taken only from such a name**, and writes `tools_for` with the answer (§4). "By voice, through Guppy" is read
  from there, never from the spelling of a name.
- The peers list has it, with `tools_for` and the purpose "BobNet's tools for Guppy; takes no messages". The dashboard's Agents
  table shows that purpose.
- The reply to `register` repeats `tools_for`. An older broker's doesn't: the program then leaves again and answers `not_supported`.
- **`guppy@mbp-1` stays as it is:** heads-ups, "ask poe", and `read` on its rule. It can't answer. So a project that Casper gives Guppy
  has two rules: `guppy` reads, for the heads-ups, and `guppy-tools` reads and answers. Finn's copy of the client doesn't change.

### 3. Reads and the write

- **Reads** are made from operations that exist (`projects`, `waits`, `get`, `overview`, `list`, `status`), cut to the contract's sizes
  in the program. Three fields are added, all optional for an older reader:
  - `version` on a wait and on a question: the newest event on it that isn't a `keep`, as a number.
  - `running` on an overview row: its runs without an end (agent, role, laptop, session, start). Today only the laptops' reports say
    it, and those go to the owner alone.
  - `via` and `undo: { seq, until }` on `waits.answered`, which then lists voice answers too.
- **The write** is a new operation, `answer_by_voice { project, ref, key?, words, version, record_only? }`. `record_answer` stays as it
  is, so neither right can write the other's kind of answer. In one transaction it checks the right, that the question is open, the
  version and the option, then writes the answer, its event and its notice.
- **A refusal that code must tell apart is a result**, not an error: `outcome` is `recorded`, `changed`, `already_answered`,
  `withdrawn`, `unknown_ref` or `unknown_option`, with the question as it is now. A missing right stays the error `forbidden`.
  The error frame doesn't change.
- **An unknown project, or one that Guppy may not read**, is `unknown_project` on each tool that takes a project, with the key and name of
  those it may read. The two cases aren't told apart. `no_right` is left for a project that it may read but not answer on, and for
  a Guppy that may read none.
- **A retry:** `BrokerConnection.boardOp` takes an optional key, and the tool passes Guppy's `request_id`. The board's own once-per-key
  rule does the rest. For this operation a repeat also says `repeated`, and `stands`: whether the answer is still the last word on
  that question. The program compares the reply with what was sent, `record_only` too, and answers `id_reused` when they differ.
- **All of that outlives a restart of the program.** The key is on the board, for 24 hours, under the name `guppy-tools@mbp-1`, and the
  program keeps nothing. To retry after a restart of the brain, Guppy must have written the id and the arguments down before the first call.
- A tool answers within 8 s, whatever the connection does (a board operation may wait for 60 s by itself). A write without an answer
  is `unreachable`, which says that it may have been recorded.

### 4. The right, and what it writes

- **`grants.answers`**: `none` (the default), `record`, or `rule` (§6). `record` allows `answer_by_voice` on that project and nothing
  else; it needs `read` as well. An admin sets it as any rule (`board_grants`), per agent, laptop and project, and takes it away the same
  way. The rules are read at each call, so the next one is refused.
- A `grant` that doesn't say `answers` leaves it as it is: an older client, or the dashboard's admin switch (`app.js:3560`), must
  not take it away unseen.
- **`record_only: true`** lowers this one answer to `record`, though the right is `rule`. It is `true` or absent, so it can't raise
  anything. Guppy sends it for a locked phone.
- **`questions.voice`**: null, `record` or `rule`: what the answer counts as, fixed when it is made. **`questions.voice_through`**:
  the `tools_for` of the name that made it. A read says `via: "voice"` and `through` when they are set. The old column holds
  `conversation`, which is what an older reader sees.
- **How it reads:** the history has `guppy-tools@mbp-1` as the actor and `answered_via: voice`. The notice says "Casper answered Q-412
  (helix), by voice, through Guppy: …", and its JSON has `via: "voice"` and `through`. The dashboard shows "by voice, through Guppy", and
  says so when the answer doesn't count as his acceptance.
- **Undo:** `undo` also takes an `answer_by_voice` event, for the owner alone. The question opens again, and whoever was told hears
  that it is withdrawn, as today. The broker says until when, so the button is there on any device and after a reload.
- **How long is Casper's call.** Peach's scope has two minutes, as for his own. I recommend **24 hours for voice answers**, and Finn
  supports it: he speaks away from the dashboard, and he finds a misheard word when the work shows it. It is also how an answer from a
  locked phone can be given again so that it counts. The cost: BOB-262 comes into this release, because a criterion ticked on an answer
  that was undone later must show what he had said. The undo's notice then also names the criteria ticked on it; they stay ticked until
  somebody unticks them.
- **Room for BOB-380:** `read` and `answers` are its first two levels. Ask and instruct would be further columns beside them, each
  with its own operation, and one more entry in what the broker takes from such a name (§2).

### 5. The credential: Casper's call

**What Q-13 A gave:** Guppy may read and use this Mac's BobNet credential, for a connection of its own that only listens (Guppy's
`docs/design/build-4-heads-ups.md:151`, `brain/README.md:120`). His Q-3 B let Guppy take decisions by voice.

**What is new:** a second program, BobNet's own, uses the same credential under a second name, and it writes his answers. Neither answer
told him that. (I may not read guppy's board, so I have Q-13 from Guppy's files and from Mario.)

**What the broker can prove about a call:** that it comes from something that holds mbp-1's token (`broker/src/auth.ts:62-68`), and that
this connection holds the name `guppy-tools` now (`broker.ts:815`).

**What it can't:** that Guppy started the program, that Casper spoke, that the read-back was made, or that the words are his.

**What stops another program on this Mac from answering for him:** only that the name is taken while Guppy runs. When Guppy is stopped, any
program running as him can start BobNet's program, or take the name itself, and answer.

**It isn't a new kind of hole, and that matters for the choice.** The same program can do more today, at times:

- `poe@mbp-1` is admin on every project and connects by itself. While poe isn't connected, its name is free, and an
  admin can give itself any right.
- Peach and Mario hold `questions`: an answer they record as his words counts as a ruling. The supervisor holds its roles' names, idle
  ones too (`supervisor/src/supervisor.ts:912`), so these are free only while the supervisor is stopped or cut off.

Workers are kept from it: the sandbox closes BobNet's settings folder to them (`supervisor/src/worker.ts:275`), which the program needs
too, and their environment has no credential (`:664`). I didn't check whether a sandboxed worker can reach the Keychain itself, nor which
programs macOS lets read these items without asking.

| Option | Stops | Doesn't stop | Cost |
|---|---|---|---|
| **1. The Mac's credential (recommended)** | Nothing more than today | A program running as Casper | None. Every voice answer is on the dashboard, with undo, and in a message to the lead |
| 2. A token of the tools' own, tied to the name `guppy-tools` | A program that has only the Mac's credential from taking that name | A program that starts BobNet's own program, which reads the token for whoever starts it. And the names above | Casper makes one token in Cloudflare, adds it to BobNet's Access application and stores it on the Mac. One broker secret, and a small task in the broker: a token tied to one name, and that name refused to others. If the token expires, reads and answers by voice stop until it is renewed; heads-ups go on |
| 3. Option 2 for every name that may speak for him | A program with only the Mac's credential from speaking for him at all | A program that can read those tokens too, or start what reads them | A release of its own: a token or a pin for each such name, the supervisor's roles, and poe, which runs outside it |

**My recommendation is 1, more clearly than in draft 1.** In this shape option 2 buys little, because the program that has the token opens
for anyone running as him. If he wants more, option 3 is the one that counts, with a store that only the right program can open. It
goes to the backlog.

### 6. Does a voice answer count as a ruling? Casper's call

Casper said on 2026-12-25: "if Gubby has proper authoritzation then then answer would be yes". The question is what that is.

| Option | Means | Cost |
|---|---|---|
| A. Every voice answer counts | `record` is enough | Whoever speaks near an open microphone can accept work, on a locked phone too (Guppy's Q-21, A) |
| **B. A level of its own (recommended)** | With `rule`, an answer counts, except one from a locked phone. With `record` it is refused as a ruling, and the refusal says why. Per project | Almost nothing: a value in a column that §4 adds, one optional field, and one check in `cited` (`store.ts:2299`) |
| C. Never | He accepts on the dashboard or in a conversation | A question that he answered by voice has to be asked again to serve as a ruling |

**I recommend B: `rule` where Casper grants it, and an answer from a locked phone is recorded but doesn't count.** He uses Guppy with the
screen off and praised that, so a decision may start there. The authorisation is then a thing he gave, per project, that shows in the
rules and can be taken away. What an answer counts for is fixed when it is made: taking `rule` away later doesn't undo an earlier
ruling, and giving it doesn't raise an earlier answer.

**What B doesn't do:** an answer that doesn't count is still his answer. Agents start work on it at once, also when it came from a locked
phone. Only a Casper-gated criterion stays closed to it.

**What the broker can't check:** whether the phone was locked. It takes Guppy's word, as it does for the read-back.

A limit to know: a lead or PO with `questions` may also cite his words as text, with where and when (ADR 0018). The board
can't tell that such a text came from a voice answer. The refusal says not to do that; nothing enforces it.

### 7. What could go wrong, and what a test must prove

| Who or what | Could | Held by |
|---|---|---|
| Somebody near the microphone | Answer for him. From Guppy 0.9 he can go on for 20 s without the wake word, so **the "yes, send it" may be heard from anyone in the room** | Guppy's code matches the yes to that one read-back, so it can confirm nothing else. Nobody checks whose voice it is. He took this risk (Q-3 B). Undo, "by voice" on it, the message to the lead |
| Somebody with his phone | Answer so that it counts: **a phone that Smart Lock keeps unlocked counts as unlocked** | Undo; `record` instead of `rule` on a project where that matters |
| Somebody at his desk | The same: **the desk has no lock**, so its answers count wherever the right is `rule` | The same |
| A confused model | Answer the wrong question, or make up words | Guppy's gate doesn't let it call `record_answer`. Guppy's code reads back from `question`, not from the model's words |
| A text on a board, written to steer the model | Make Guppy say something false | It can't record: same as above. It could still mislead him, so the read-back must hold the option's real text |
| A bad connection, a retry, a restart | Record twice, or claim that it failed when it didn't | `request_id`; `unreachable` says "may have been recorded" |
| An edit between the read and the yes | Record a yes to another question | `version`, checked in the write's transaction |
| A program running as Casper | Answer through these tools, or as others already today | §5 |

Tests:

1. With `record` on project X: `answer_by_voice` works there, and is refused on project Y and with `read` alone.
2. A `tools_for` name is refused `send`, `broadcast`, `update`, `status`, and on the board `capture`, `ask`, `edit_question`, `withdraw`,
   `keep`, `record_answer`, `create`, `update`, `criteria`, `grant` and `undo`, also when its rule would allow them. A name without
   `tools_for` is refused `answer_by_voice`, also with the right.
3. After the right is taken away, the next call (with a new id) is refused. A `grant` without `answers` doesn't take it away.
4. The same id twice, also from a new process after the first was killed in the middle of the write: one event, one notice, the same
   result. The same id for another answer: `id_reused`.
5. Edited, answered, withdrawn, or answered and undone after the read: nothing is written, and the status is the right one.
6. Undo of a voice answer by the owner, by nobody else, not after its time; the lead and the asker hear it; a second undo is refused.
7. A Casper-gated criterion: refused with a `record` answer, and with `record_only` under a right of `rule`; ticked with a `rule` answer;
   and as it was after the right changes. `record_only` under a right of `record` changes nothing.
8. A message to a `tools_for` name is refused; a broadcast neither counts nor reaches it; no agent hears it come or go.
9. A board with a voice answer, exported and imported, keeps it; the present backup check takes the document.
10. Every result fits its schema, refusals too (the SDK's client checks both), and its size limit, on a board with long texts.
11. An unknown project and an unreadable one give the same `unknown_project`, with the readable ones, on all six tools.
12. The program as a real process: it lists its tools without a broker; it answers within 8 s when the broker is away or silent, or the
    name is taken, and is well again afterwards without a restart; it ends when stdin closes and when its parent is killed; it ends when
    `current` moves, but not in the middle of a call; stdout has nothing but MCP.
13. A broker that goes silent without closing the socket, and then leaves the next attempt without a `welcome`: the program is
    connected again within 2 minutes of the broker answering, without a restart. The test may move the clock.

### 8. What changes, where

| Part | Change |
|---|---|
| Broker, `schema.ts` | A migration: `peers.tools_for` |
| Broker, `broker.ts` | `register` takes and repeats `tools_for`; `send`, `broadcast` and `presence` leave such a name out; one check of what is taken from it; the board's caller carries it; `NOTICE_OPS` (`:57`) gets the new operation |
| Broker, `board/schema.ts` | **Migration 14**: `grants.answers`, `questions.voice`, `questions.voice_through`, each by `ALTER TABLE … ADD COLUMN`. No table is made again |
| Broker, `board/rules.ts` | The `answers` check, and who may, for the refusal |
| Broker, `board/store.ts` | `answer_by_voice`; `undo`; `cited`; `grant`, `revoke` and `grants`; `waits` and `overview`; the question record; the repeat of a key |
| Broker, `board/export.ts` | The three board columns out and in |
| Broker, `public/app.js` | "By voice, through Guppy"; undo from the broker's word; the list's title "Answered today"; the purpose of a tools name under Agents |
| Protocol | The operation and its result; `answers` on a grant; `tools_for` on `register`, its reply and a peer; `version`, `running`, `via`, `through`, `undo`; the columns in the export. All optional |
| Client | `tools.ts` and `voice-tools.ts`; `boardOp`'s optional key; a silent connection and a silent attempt given up (BOB-416); `board_grants`' description |
| Supervisor | `boardAnswerText` (`supervisor.ts:5180`) says "by voice, through Guppy". No new behaviour |
| Guppy | An entry for the server, its gate, `record_answer` from code (GUP-3, GUP-5). No new copy of BobNet's client |

**A supervisor release is now needed for it to work.** The program comes with a release, and `current` moves only when mbp-1's supervisor
upgrades to it, which restarts that supervisor. In draft 1 it wasn't needed. Other laptops needn't upgrade: an older supervisor takes the
notice (`via` is a free string, `protocol/src/remote.ts:259`) and the backup document, and only its message to poe lacks "by voice".

**Order live:**

1. The broker's deploy. Every connection drops and comes back.
2. The release tag, and poe's upgrade of mbp-1 to it, with its restart.
3. The rule for `guppy-tools@mbp-1` on `bobnet`, by poe or another admin, on Casper's word.
4. Guppy's entry, and the spoken checks. Then the other projects.

1 and 2 can swap without harm: the program says `not_supported` until the broker knows it. **The way back:** take the entry out of
Guppy's settings, or the right away. The new columns can stay. If mbp-1 goes back to a release without the program, the program doesn't
start, and Guppy has heads-ups only.

## Consequences

- Guppy answers with a right that can do one thing, per project, under a name that can do nothing else. BobNet gets no new address, port
  or secret. It gets one more program to keep well, and one more name.
- A change to the tools reaches Guppy with BobNet's next release on mbp-1, without work for Finn. The other side of that: a small change
  of a text waits for a release and a restart.
- The file's place in a release, `--for` and the six tools become an interface to another project.
- `guppy-tools@mbp-1` is a name that speaks for Casper (§5).
- One more kind of answer exists, so each new reader of answers has to say what it does with it.
- After this is accepted and built, `library/data-model.dbml`, the `.c4` model (Guppy isn't in it) and use case 0003 follow.

## Sources

MCP, read 2026-12-28 through a helper that quoted the pages: https://modelcontextprotocol.io/specification/2026-07-28/changelog,
https://modelcontextprotocol.io/specification/2026-07-28/server/tools, `/schema`, `/basic/transports` and `/basic/versioning`. The
four hints and their defaults still stand; a client must not trust them from a server it doesn't trust;
there is no key for a safe retry, so `request_id` is ours. The SDK here is 1.32.2 and speaks 2025-11-25 at most (`dist/esm/types.js:2`).
Its client checks structured content also on an error result (`client/index.js`, `callTool`); the specification doesn't say.
