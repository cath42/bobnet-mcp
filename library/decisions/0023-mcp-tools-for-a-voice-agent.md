---
status: accepted
date: 2026-12-28
decision-makers: [Casper, Toad]
feature: BOB-365
---
# MCP tools for a voice agent: a program of BobNet's that the agent starts, and answering is a right of its own

- **Status:** accepted (Casper, 2026-12-28), for BOB-365 (session `BOB-365 design 1`). He gave three answers to poe on 2026-12-28 at
  15:33 CST (`m_c6e4832b`); they are recorded on the `bobnet` board:

  | Question | His words | Decides |
  |---|---|---|
  | Q-43, the scope: C | "the mcp exposes tools that guppy can use, if i ask a question or make a request related to a project but where no tool fits the question or request, guppy should determine to use a tool that message poe with the request" | The six tools, 24 hours of undo (§4), and asking poe (§9) |
  | Q-44, voice answers as rulings: A | "A always" | Every voice answer counts, from a locked phone too (§6) |
  | Q-45, the credential: A | "A" | The program uses this Mac's credential (§5) |

- **Changed on 2026-12-29: no read-back, and no yes to it.** Casper, typed to poe about 12:25 CST, on Guppy's design: "Huh, you are designing guppy to work in
  a way that it repeats what I said to me and then I have to say another command to send it? Absolutely not, it should be a conversation like it is
  now". So he says it, Guppy does it and says that it did, and it asks only when it can't tell what he means. This replaces the read-back in guppy's
  Q-3, for answers and for requests to poe. What follows from it is in §6 and §7. A correction by voice (§3) comes with it, and taking an answer back by
  voice, which poe put into BOB-365 (`m_5e588e0d`, `m_c2a7616b`). Both are decided here and built (BOB-458).
- **Accepted doesn't mean agreed with Finn in full:** the shapes of §9's two tools go to him next. The rest he agreed (`m_e443cda7`).
- **Draft 3** carries these answers and Finn's needs for asking poe (`lead/bob365/finn-needs-poe.md`). Draft 2 made the tools a program that
  Guppy starts, with a name of its own (`lead/bob365/rulings-1.md`). Draft 1 had them inside Guppy's brain.
- **The tools' contract** is `architecture/bob365/tool-contract.md`: names, inputs, results, errors, limits.
- **It extends** ADR 0001 (§4 callers, §5 rights, §7 answers, §12 keys), 0008 (§1, the `current` link), 0009 (answer notices) and
  0018 (rulings).
- Line numbers: BobNet at `14af96a`, paths under `packages/`; Guppy at `e2e3d69`, paths under its repo.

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
- **Messages wait for their reader.** One that wasn't acked is delivered again at each registration (`broker.ts:301-305`, `:787`; test
  `remote-wire.test.ts:79`), until it expires after 30 days. A reply names its message in `in_reply_to`, which must still exist (`:331`).
  A `send` has no key, so a retry of it sends twice.
- **poe is an interactive Claude Code session** on the ordinary client (`@bobnet/client`, seen in the peers list). A message wakes it as a
  channel event with `from` and `message_id`, and poe answers with `send_message`, `to` and `in_reply_to` (`client/src/server.ts:22`,
  `:242`). The client acks when it has handed the event to the session (`:171`), so an ack doesn't mean that poe read it.
- **Undo** takes back only the owner's own dashboard act, for two minutes (`store.ts:3111`, `:3122`). The page knows what can
  be undone only from its own reply (`broker/public/app.js:1810`), so a reload loses the button.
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

**Asking poe** (§9):

| Option | For | Against |
|---|---|---|
| A. Let a tools name use `send`, checked for its recipient | No new frame | A retry sends twice, unless `send` gets a key. The program would write the text that says who asked, and the client would name the recipient |
| **B. A frame of its own, `tools_ask`, whose recipient the broker holds; replies are ordinary messages (chosen)** | The recipient can't be chosen by anyone who calls. The id makes a retry safe. Replies wait in the queue that exists. No table | One more frame type |
| C. A table of requests and replies | Could list requests, and show them on the dashboard | A migration, a sweep and new reads, for something Guppy knows already |
| D. Guppy's own connection, `guppy@mbp-1` | It can send today | Not an MCP tool, which Casper asked for. Guppy's code has no way to send, on purpose |

One tool that waits for the reply was refused too: Finn needs a send that returns at once, a request may get several replies, and a call that
waits would hold the program up at an upgrade.

## Decision

### 1. The program, and how it lives

- **It is `client/src/tools.ts`**, a small new program beside `bin.ts`, with the nine tools in `client/src/voice-tools.ts` (`take_back_answer` is the ninth, 2026-12-29). Guppy starts
  `node <root>/current/packages/client/src/tools.ts --for Guppy`, with the node that runs the brain (both need 24 or newer) and
  `<root>` = `~/.local/share/bobnet`. That path is part of the contract: a release may not move the file.
- **An upgrade reaches it by itself.** Node resolves the link at the start, so a running program stays whole on its own release. Once a
  minute it looks whether `current` leads to another one. If so, and no call is running, it ends with 0. Guppy starts a server that has
  ended, and so gets the new one. The supervisor needn't tell anyone.
- **It reads** BobNet's settings on this Mac and the credential they name, with the client's own `config.ts` (`loadConfigLater`), once, after
  Guppy has initialized it. The Keychain is read by a child process (`security`) that the program doesn't block on, because macOS may ask
  Casper and hold it up: calls are answered meanwhile, and the program's end stops the child. Not by a thread: a blocked one could hold up
  that end. It writes no file. It logs to stderr, and
  never a question, an answer, a request, a reply or a credential.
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
- **It never deregisters.** That would drop the replies that wait for it (`broker.ts:311`). It only closes its connection.
- **The name taken:** it stays up, tries again every 5 s, and answers `unreachable` with `reason: "name_taken"`. After a clean end the
  name is free at once. After a lost network a program **started again** can wait 90 s; a running one takes its own name back.
- **One client, one process.** The brain has the only client, hands the model the five reads, and calls
  `record_answer`, `take_back_answer`, `ask_poe` and `poe_replies` from its code alone.
  Guppy's gate is what keeps those four from the model.
- **No new way in from the internet**, and no port: it listens only on its own stdin.
- **BOB-365's AC 6 holds as written:** every read, answer and request goes through a separate MCP server of BobNet's.
- An agent off this Mac is a later matter. The tools need only a function that runs a board operation, so option C can take them over.

**Tried on this Mac**, with small scripts and today's client: a program started through a link sees it move (`process.argv[1]` keeps the
link, `import.meta.url` has the real path); a child over real pipes ended within 0.4 s of its stdin closing, and also when its parent was
killed; today's client with the MCP SDK loaded, connected to nothing, took 47 MB. The build measures the real program after a day. The aim
is under 100 MB.

### 2. The second name

- **`guppy-tools@mbp-1`**, which the program makes from `--for Guppy`. The rule with the right to answer is this name's.
- **`register` takes an optional `tools_for`** (`Guppy`, spelled as it is to be shown). The broker keeps it with the peer, and
  - refuses a `send` to it: `unknown_peer`, "guppy-tools@mbp-1 runs BobNet's tools for Guppy and takes no messages". The one exception is
    poe's reply to a request of its own (§9);
  - leaves it out of broadcasts, and tells no agent when it comes or goes. The dashboard still hears it;
  - **takes five things from it: board reads, `answer_by_voice`, `take_back_by_voice` (§3), `tools_ask` (§9) and `ack`.** A message, a broadcast, an update, a capture, a
    deregistration or any other write is `forbidden`, whatever its rule says. So AC 3 can be shown at the broker, which draft 1 couldn't.
- **`answer_by_voice` and `take_back_by_voice` are taken only from such a name**, and writes `tools_for` with the answer (§4). "By voice, through Guppy" is read
  from there, never from the spelling of a name.
- The peers list has it, with `tools_for` and the purpose "BobNet's tools for Guppy; takes only poe's replies". The dashboard's Agents
  table shows that purpose.
- The reply to `register` repeats `tools_for`. An older broker's doesn't: the program then closes its connection and answers `not_supported`.
- **`guppy@mbp-1` stays as it is:** heads-ups, and `read` on its rule. It can't answer. So a project that Casper gives Guppy
  has two rules: `guppy` reads, for the heads-ups, and `guppy-tools` reads and answers. Finn's copy of the client doesn't change.

### 3. Reads and the write

- **Reads** are made from operations that exist (`projects`, `waits`, `get`, `overview`, `list`, `status`), cut to the contract's sizes
  in the program. Three fields are added, all optional for an older reader:
  - `version` on a wait and on a question: the newest event on it that isn't a `keep`, as a number.
  - `running` on an overview row: its runs without an end (agent, role, laptop, session, start). Today only the laptops' reports say
    it, and those go to the owner alone.
  - `via` and `undo: { seq, until }` on `waits.answered`, which then lists voice answers too.
    **The page keeps a voice answer listed while it can be undone** (2026-12-29, for BOB-446): it asks `waits` with `since` a day back and
    shows a row that is of today or whose `undo.until` is ahead. No broker change. The list is the newest 50 (`store.ts:84`).
- **The write** is a new operation, `answer_by_voice { project, ref, key?, words, version }`. `record_answer` stays as it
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
  that question. **The broker compares** the call with the one it kept, and answers `id_reused` when they differ; the program compares nothing (as built,
  BOB-442: `voiceAgain`, `board/store.ts:1832`).
  - Every argument counts: `project`, `ref`, `key`, `words`, and `version` too. So a retry sends the version of the first call, not a newer one.
  - A refusal that is a result is kept under the id as well, and a repeat gives it with the question as it was then. A new try
    needs a new id. An error, such as `forbidden`, isn't kept: a retry is judged anew.
  - A repeat is looked up before the right. An id that was used gives its first result also after the right was taken away; it writes nothing.
- **A correction** (2026-12-29; Finn's proposal, his field name). "No, I meant B" is a call with `replaces`, the id of the answer that it corrects, in the place of
  `version`: exactly one of the two. In one transaction the broker takes that answer back and writes the new one.
  - **When:** `replaces` is a key in `op_keys` of the same tools name, for a `recorded` `answer_by_voice` on the same question or action; that answer is still the last
    word on it (`lastWord`), and its event is at most 24 hours old. The right is checked first, as for any answer, and the option before anything is written.
  - **No version is needed:** an answered question can't be edited (`editQuestion`), so as long as that answer stands, the text and options are those he answered.
  - **Else nothing is written, and the outcome is the question as it is now:** `changed` when it is open, `already_answered`, or `withdrawn`. No new outcome. Why an id
    names nothing isn't told apart: unknown, a refusal's, another question's or another name's. Too late can be told from answered elsewhere: `at` of the
    answer that stands is then that of the one named. After 24 hours the key is gone too, and the result is the same.
  - **Two events, as if he had undone it and answered again:** an `undo` with `undo_of`, then an `answer_by_voice`, at the same time and both by the tools name. One event for
    both was refused: an event keeps only what changed, so words that stay the same would be missing from the answer that a ruling cites. With two, the version, the
    dashboard's Undo, a ruling's `undone_at` and `again_at` (both the time of the correction), the export and the import work as they are. No migration.
  - **One notice, not two.** After "withdrawn, it is open again" a lead would open the work again, and a moment later read an answer. So one message, on the second event, says what
    holds now, then that it replaces the first, which is withdrawn, with its option, words and time, and the criteria ticked on the first. It goes to the lead, the asker and
    whoever was told of the first. Its JSON has `replaces: { key, option, words, at }` and `ticked`, both optional. An older supervisor reads it as an answer, which is what holds.
  - **Undo of a correction** on the dashboard opens the question; the first answer doesn't come back. A correction of a correction names the newest, and each has its own 24 hours.
  - **The key compares `replaces`** as it does the other arguments. The first call repeated gives its first result, with `stands: false`.
  - **Refused:** `replaces` beside `version` (an answer that stands can't have another text, so there is nothing for it to guard); the newer `version` alone as the sign of a
    correction (any read gives it, so a slip in Guppy's code would overwrite an answer that he gave on the dashboard).
- **Taking back** (2026-12-29; poe's scope, `m_c2a7616b`). "Forget it", "that was for the other question", "no, I haven't done it": `take_back_answer` in the program, the operation
  `take_back_by_voice { project, ref, takes_back, words }` at the broker, always with a key. `takes_back` is the id of the answer.
  - **It is allowed for the same answers as a correction**, found by the same check, and it needs the same right, `answers`. It does what the dashboard's Undo does, by the same code:
    the question opens, an `undo` event with `undo_of` is written, by the tools name, and the undo's notice goes out. `words`, what he said, are the event's `reason` and in the notice's
    optional `said`, so that a take-back by mistake can be seen as well as an answer.
  - **`taken_back`** is its one new outcome, with the question as it is now and so the version that a new answer needs. Otherwise the outcomes of a correction: `changed` (no answer stands),
    `already_answered`, `withdrawn`, `unknown_ref`. It has its own key, kept with what was sent, as an answer's is; on a repeat `stands` says whether the question is still open by it.
  - **An answer that is still on its way.** After `unreachable`, Guppy may name an answer that the board doesn't have. Then the broker writes that id into `op_keys`, under this operation, in the
    same transaction, also when the outcome is a refusal. An answer that arrives later under it is `id_reused`. That the connection sends in order would nearly be enough; this makes it certain, for one
    row that lasts 24 hours. A key that is there already is never touched.
  - **After a correction** it opens the question; the first answer doesn't come back.
  - **"For the other question" is two calls**, a take-back and an answer, without a shared transaction: two questions, maybe on two projects with different rights, and each result can be told to him.
  - **A tool of its own**, not a field of `record_answer`: an answer without an option or words would be another thing under the same name, and a slip that leaves both out would take an answer back.
- **The operation `undo` stays refused to a tools name.** It takes the number of any event, his dashboard answers and a release's close among them. `replaces` and `takes_back` take only an id
  under which this same name recorded an answer. So neither can touch an answer given on the dashboard, in a conversation or through another name.
- **All of that outlives a restart of the program.** The key is on the board, for 24 hours, under the name `guppy-tools@mbp-1`, and the
  program keeps nothing. To retry after a restart of the brain, Guppy must have written the id and the arguments down before the first call.
- A tool answers within 8 s, whatever the connection does (a board operation may wait for 60 s by itself). A write without an answer
  is `unreachable`, which says that it may have been recorded.

### 4. The right, and what it writes

- **`grants.answers`**: yes or no, no by default, a flag like `questions`. It allows `answer_by_voice` and `take_back_by_voice` on that project and nothing
  else; it needs `read` as well. An admin sets it as any rule (`board_grants`), per agent, laptop and project, and takes it away the same
  way. The rules are read at each call, so the next one is refused.
- A `grant` that doesn't say `answers` leaves it as it is: an older client, or the dashboard's admin switch (`app.js:3857`), must
  not take it away unseen.
- **`questions.voice_through`**: the `tools_for` of the name that made the answer, and null for every other answer. A read says `via: "voice"`
  and `through` when it is set. The old column holds `conversation`, which is what an older reader sees.
- **How it reads:** the history has `guppy-tools@mbp-1` as the actor and `answered_via: voice`. The notice says "Casper answered Q-412
  (helix), by voice, through Guppy: …", and its JSON has `via: "voice"` and `through`. The dashboard shows "by voice, through Guppy".
  In the history the page says "Casper · by voice, through Guppy", with the recorded actor in the title (2026-12-29, for BOB-446). It
  decides that from the event (`answer_by_voice`, `through`), never from the actor's name; any other event of a tools name shows the
  actor as recorded. One more since the correction: an `undo` of a tools name on a question is his too, and reads the same way, by the
  `voice_through` that it takes away.
- **Undo on the dashboard:** `undo` also takes an `answer_by_voice` event, for the owner alone. The question opens again, and whoever was told hears
  that it is withdrawn, as today. The broker says until when, so the button is there on any device and after a reload.
- **For 24 hours** (Q-43), where his own dashboard answer keeps its two minutes: he speaks away from the dashboard, and he finds a misheard
  word when the work shows it. BOB-262 comes into this release for it, because a criterion ticked on an answer that was undone later must
  show what he had said. The undo's notice then also names the criteria ticked on it; they stay ticked until somebody unticks them.
  **How a ruling says it** (2026-12-29, BOB-262): `CriterionRuling.answer?: { undone_at, again_at? }`, absent while the cited answer stands
  and on a quote. The cited answer is the newest answer event on the question below the ruling's event (`schema.ts:550`), and `words` is
  what he said in it, never the live answer. `undone_at` is when that answer was taken back; `again_at` is when the answer that stands
  now was given, absent when none does. A done mark without a note keeps "done" as `words`. No migration, and nothing in the export.
- **Room for BOB-380:** `read` and `answers` are its first two levels. Its ask level (raise questions on a board) and instruct
  would be further columns beside them, each with its own operation, and one more entry in what the broker takes from such a name (§2).

### 5. The credential: this Mac's (Casper, Q-45: "A")

**What Q-13 A gave:** Guppy may read and use this Mac's BobNet credential, for a connection of its own that only listens (Guppy's
`docs/design/build-4-heads-ups.md:151`, `brain/README.md:120`). His Q-3 B let Guppy take decisions by voice.

**What was new**, and what Q-45 asked: a second program, BobNet's own, uses the same credential under a second name, and it writes his answers. (I may not read guppy's board, so I have Q-13 from Guppy's files and from Mario.)

**What the broker can prove about a call:** that it comes from something that holds mbp-1's token (`broker/src/auth.ts:62-68`), and that
this connection holds the name `guppy-tools` now (`broker.ts:815`).

**What it can't:** that Guppy started the program, that Casper spoke, or that the words are his.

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
| **1. The Mac's credential (chosen)** | Nothing more than today | A program running as Casper | None. Every voice answer is on the dashboard, with undo, and in a message to the lead |
| 2. A token of the tools' own, tied to the name `guppy-tools` | A program that has only the Mac's credential from taking that name | A program that starts BobNet's own program, which reads the token for whoever starts it. And the names above | Casper makes one token in Cloudflare, adds it to BobNet's Access application and stores it on the Mac. One broker secret, and a small task in the broker: a token tied to one name, and that name refused to others. If the token expires, reads and answers by voice stop until it is renewed; heads-ups go on |
| 3. Option 2 for every name that may speak for him | A program with only the Mac's credential from speaking for him at all | A program that can read those tokens too, or start what reads them | A release of its own: a token or a pin for each such name, the supervisor's roles, and poe, which runs outside it |

**He chose 1.** In this shape option 2 buys little, because the program that has the token opens for anyone running as him. Option 3 is the one
that would count, with a store that only the right program can open. It is BOB-450, in the backlog.

### 6. A voice answer counts as his acceptance, always (Casper, Q-44: "A always")

- Casper said on 2026-12-25: "if Gubby has proper authoritzation then then answer would be yes". **That authorisation is the right of
  §4 itself.** With it, an answer counts like any other he gives. Without it, there is no voice answer: it is refused and not written.
- So the ruling check doesn't change: `cited` (`store.ts:2293`) takes an answered question, whatever way it was answered. A ruling given by
  voice stays one when the right is taken away later.
- **The risk he accepted:** nobody checks who speaks. Anyone near an open microphone, within the 20 s after his own words, or at his locked
  phone, can answer and so accept work.
- **Since 2026-12-29 nothing is heard before it is written.** These follow from his decision for a conversation.

  **What protects him now:**
  - The board and the message have his words as transcribed, beside the option. So a lead can see when the two don't fit.
  - Guppy's code makes the call, not the model, and takes the words from the transcript.
  - `version`: a question that was edited isn't answered.
  - Guppy says what was recorded, from the result. For 24 hours he can then correct it or take it back by voice, or undo it on the dashboard.
  - Every such answer shows as given by voice, and the right is given for each project.

  **What no longer does:**
  - **A misheard word** is on the board as it was heard. He finds it in what Guppy says afterwards, or in the work.
  - **A wrong question or option picked by the model** is recorded, and `version` doesn't see it. He can correct it by voice, or take it back and answer the right question.
  - **Somebody else in the room** answers with one sentence. Before, that person had to say yes too, and he could have heard the read-back.
  - **A request to poe** is with poe at once and has no undo. A correction is a second request with `follows`; poe may have acted by then.
  - **Taking back is as open as answering:** a misheard word or somebody else can take back an answer that he gave by voice in the last 24 hours. Never one that he gave otherwise. The question
    waits again, and the message to the lead has the words.
  - An undo, a correction or a take-back takes back the answer, not the work that an agent did on it in the meantime.
- Draft 2's level `rule`, the field `record_only` and the mark `counts` are gone with this. If he wants a narrower rule some day, it is a second value
  of the right.

### 7. What could go wrong, and what a test must prove

| Who or what | Could | Held by |
|---|---|---|
| Somebody near the microphone, at his desk, or with his phone, locked or not | Answer for him, so that it counts. From Guppy 0.9 he can go on for 20 s without the wake word, and **anyone in the room can speak in that time** | Accepted by him (Q-44). Nothing stops it before it is written. Afterwards: Guppy says it aloud, "by voice" on it, the message to the lead, undo |
| The same people | Send poe a request, and hear the reply. **There is no undo: poe has it at once** | The message says that nobody verified the speaker. What poe does with it is settled (§9): his own decisions come back to him as questions |
| A misheard word | Record what he didn't say, or send it to poe | Guppy says what was recorded; the correction and undo. For poe only a second request with `follows` |
| A confused model | Pick the wrong question or option | Its code takes the option from the question's own and the words from the transcript, so the model can't make up words. A wrong pick is written; his words beside it show it. The correction and undo |
| A text on a board or in a reply of poe's, written to steer the model | Make Guppy say something false, or pick an option that he didn't choose, **in a turn in which he said something**. The read-back stopped that; now it is written | Guppy's code records and sends only in a turn that began with his voice, and only what he said. So the words on the board wouldn't fit the option. What goes to poe is what he said, not what the model wrote |
| A bad connection, a retry, a restart | Record or send twice, or claim that it failed when it didn't | `request_id`; `unreachable` says "may have been recorded", or sent |
| An edit between the read and his answer | Record his answer to another text | `version`, checked in the write's transaction |
| A correction that comes late, or after he answered elsewhere | Overwrite an answer that he gave on the dashboard | `replaces` names one answer; the write checks that it is still the last word |
| A program running as Casper | Answer through these tools, or as others already today | §5 |

Tests:

1. With the right on project X: `answer_by_voice` works there, and is refused on project Y and with `read` alone.
2. A `tools_for` name is refused `send`, `broadcast`, `update`, `status`, and on the board `capture`, `ask`, `edit_question`, `withdraw`,
   `keep`, `record_answer`, `create`, `update`, `criteria`, `grant` and `undo`, also when its rule would allow them. A name without
   `tools_for` is refused `answer_by_voice`, also with the right.
3. After the right is taken away, the next call (with a new id) is refused. A `grant` without `answers` doesn't take it away.
4. The same id twice, also from a new process after the first was killed in the middle of the write: one event, one notice, the same
   result. The same id for another answer: `id_reused`.
5. Edited, answered, withdrawn, or answered and undone after the read: nothing is written, and the status is the right one.
6. Undo of a voice answer by the owner, by nobody else, not after 24 hours; the lead and the asker hear it; a second undo is refused.
7. A Casper-gated criterion is ticked with a voice answer made under the right, and stays so after the right is taken away. Without the right
   there is no answer to cite.
8. A message to a `tools_for` name is refused; a broadcast neither counts nor reaches it; no agent hears it come or go.
9. A board with a voice answer, exported and imported, keeps it; the present backup check takes the document.
10. Every result fits its schema, refusals too (the SDK's client checks both), and its size limit, on a board with long texts.
11. An unknown project and an unreadable one give the same `unknown_project`, with the readable ones, on every tool that
    looks into a board.
12. The program as a real process: it lists its tools without a broker; it answers within 8 s when the broker is away or silent, or the
    name is taken, and is well again afterwards without a restart; it ends when stdin closes and when its parent is killed; it ends when
    `current` moves, but not in the middle of a call; stdout has nothing but MCP.
13. A broker that goes silent without closing the socket, and then leaves the next attempt without a `welcome`: the program is
    connected again within 2 minutes of the broker answering, without a restart. The test may move the clock.
14. `tools_ask` reaches poe and nobody else; a frame that names a recipient changes nothing. It is refused from a name without `tools_for`, and from a tools
    name that the broker's setting doesn't have. The message says that it is Casper's, by voice, through Guppy, not verified.
15. The same id twice, also from a new process after a kill in the middle: one message, `repeated`. With other words, project or `follows`: `id_reused`,
    and nothing sent.
16. To a tools name, only poe's reply to a request of that name gets through. Refused: poe without `in_reply_to`, or with one that isn't its request; poe with a second recipient; and
    anyone else, with a right `in_reply_to` too. The refusal tells poe what to do.
17. Two requests open, two replies to one of them: each reply comes under its request, in order. One that came while the program was off is there after
    its start. It is there again after a restart until it was told, and not after that.
18. poe offline, and poe never registered: `poe_connected` is false, and the request is delivered when poe registers. poe's client as it is today
    (`send_message` with `in_reply_to`) can answer it.

For the correction (2026-12-29):

19. `replaces` with a standing answer: the question has the new answer, `undo_until` is 24 hours after the correction, and the history has the `undo` with `undo_of` and the new
    `answer_by_voice`, both by the tools name. The same for an action, which stays done with the new words. When the write fails in the middle, the first answer stands.
20. One notice, not two, to the lead, the asker and whoever was told of the first answer, also when the lead has changed since. Its text says what holds, that the first is withdrawn, and
    what was ticked on it. The supervisor's line says the same; a notice without `replaces` reads as before.
21. Nothing is written, and the first answer goes on standing if it stood, with: an unknown id; the id of a refusal, of another question, of another tools name; an answer undone since
    (`changed`), undone and given again on the dashboard, replaced already, or older than 24 hours (`already_answered`), undone and withdrawn (`withdrawn`); an option
    that isn't there (`unknown_option`). An answer recorded by `record_answer` or given on the dashboard can't be named at all.
22. Too late: `item.answer.at` is the `recorded.at` of the answer that was named, and `undo_until` is null. Answered elsewhere: it isn't. Test both sides of the 24 hours with a clock that
    moves the event's age and the key's.
23. With the right taken away: `no_right`, and the first answer stands. The id of a correction that was recorded before still gives its result.
24. A correction of a correction works with the newest id and not with the first. Two corrections of the same answer: the second is `already_answered`.
25. The correcting call again: one result, `repeated`, no event and no notice. The same id with another `replaces`, or with `version` in its place: `id_reused`. The first id
    again: its first result, with `stands: false`.
26. `version` and `replaces` both, or neither: `failed` from the tool, `invalid` from the broker, and nothing is written.
27. A criterion ticked on the first answer: its ruling shows what he had said then, with `undone_at` and `again_at`, also when the correction has the same words or option. It stays ticked.
28. The dashboard's Undo of a correction opens the question, and everyone who was told of either answer hears it. Undo of the first answer's event is refused as undone already.
29. A board with a correction, exported and imported, has the same history and ruling. An import has no keys, so `replaces` of an answer from before it writes nothing.
30. `undo` as an operation is still refused to a tools name, with the right too (test 2).

For taking back (2026-12-29):

31. An answer, a done mark and a correction are taken back: the question is open, `item` has the version, and an answer with that version is recorded without a new read. After a correction the first
    answer doesn't come back. The history has the `undo` with `undo_of` and his words.
32. One notice, to the same agents as the dashboard's Undo, by voice, through Guppy, with what was withdrawn, his words and the criteria ticked on it. It holds up again what it held.
33. The refusals of test 21, 22 and 23 for `takes_back`, with the board unchanged. An answer from the dashboard, a conversation or another tools name can't be taken back.
34. An id that the board doesn't have: the outcome is the question's, and an answer that arrives afterwards under that id is `id_reused` and writes nothing. Also when the answer is sent first and held up
    on its way, and the take-back overtakes it. A key that exists is unchanged by a take-back that names it, another name's too.
35. The same take-back again, also from a new process: the first result, `repeated`, no event and no notice; `stands` is false once the question is answered again. With other words or another
    `takes_back`, or under the id of an answer, and an answer under the id of a take-back: `id_reused`.
36. `take_back_by_voice` is refused to a name without `tools_for`, to the owner, and without a key. A criterion ticked on the answer stays ticked, and its ruling has `undone_at`.

### 8. What changes, where

| Part | Change |
|---|---|
| Broker, `schema.ts` | A migration: `peers.tools_for`. Nothing for §9 |
| Broker, `wrangler.jsonc` | One plain setting: which tools name may ask, and whom (§9) |
| Broker, `broker.ts` | `register` takes and repeats `tools_for`; `send`, `broadcast` and `presence` leave such a name out; one check of what is taken from it; the board's caller carries it; `tools_ask`, and poe's reply let through (§9); `NOTICE_OPS` (`:57`) gets the new operation |
| Broker, `board/schema.ts` | **Migration 14**: `grants.answers` and `questions.voice_through`, each by `ALTER TABLE … ADD COLUMN`. No table is made again |
| Broker, `board/rules.ts` | `answers` as one more flag, with its words for the refusal |
| Broker, `board/store.ts` | `answer_by_voice`; `undo`; `grant`, `revoke` and `grants`; `waits` and `overview`; the question record; the repeat of a key |
| **The correction** (§3) | Protocol: `replaces` on the operation, `version` optional, `replaces` on the answer's notice. Broker: `answer_by_voice`, the key's comparison, the notice. Page: the `undo` of a tools name as his. Supervisor: `boardAnswerText`. Client: the tool's input and texts, and new example results. No migration |
| **Taking back** (§3) | Protocol: the operation, its result, `said` on the notice. Broker: `take_back_by_voice`, one function shared with `undo` and the correction, the key's comparison; `TOOLS_BOARD_OPS` and `NOTICE_OPS` have it. Page: his words beside the `undo`. Supervisor: `boardAnswerText`. Client: the ninth tool, its schemas and examples. No migration |
| Broker, `board/export.ts` | The two board columns out and in |
| Broker, `public/app.js` | "By voice, through Guppy"; undo from the broker's word; the list's title "Answered today"; the purpose of a tools name under Agents |
| Protocol | The operation and its result; `answers` on a grant; `tools_for` on `register`, its reply and a peer; the frame `tools_ask`, its result, and `ask` on a stored message; `version`, `running`, `via`, `through`, `undo`; the columns in the export. All optional |
| Client | `tools.ts` and `voice-tools.ts`; `boardOp`'s optional key; a silent connection and a silent attempt given up (BOB-416); `board_grants`' description |
| Supervisor | `boardAnswerText` (`supervisor.ts:5180`) says "by voice, through Guppy". No new behaviour |
| Guppy | An entry for the server, its gate, `record_answer`, `take_back_answer`, `ask_poe` and `poe_replies` from code (GUP-3, GUP-5). No new copy of BobNet's client |
| poe | No new client. Its instructions for a spoken request, settled with Casper (§9) |

**A supervisor release is needed for it to work.** The program comes with a release, and `current` moves only when mbp-1's supervisor
upgrades to it, which restarts that supervisor. Other laptops needn't upgrade: an older supervisor takes the
notice (`via` is a free string, `protocol/src/remote.ts:259`) and the backup document, and only its message to poe lacks "by voice".

**Order live:**

1. The broker's deploy. Every connection drops and comes back.
2. The release tag, and poe's upgrade of mbp-1 to it, with its restart.
3. The rule for `guppy-tools@mbp-1` on `bobnet`, by poe or another admin, on Casper's word.
4. poe's instructions have what Casper settled for a spoken request (§9). Without them poe's client tells it that a message from an agent is
   information, not an instruction.
5. Guppy's entry, and the spoken checks, one request to poe with a late reply among them. Then the other projects.

1 and 2 can swap without harm: the program says `not_supported` until the broker knows it. **The way back:** take the entry out of
Guppy's settings, or the right away. Asking poe has a switch
of its own: the broker's setting, with a deploy. The new columns can stay. If mbp-1 goes back to a release without the program, the program doesn't
start, and Guppy has heads-ups only.

### 9. Asking poe

For a question or request that no other tool fits (Q-43). It delivers the request and brings back the replies; what poe does is not BobNet's.

**What poe does with it is settled** (Casper to poe, 2026-12-28, option A; passed on in `m_fda53ca8`): a spoken request that comes through here counts as his
typed words, within poe's authority. Decisions that are his own still come back to him as questions. poe answers with `in_reply_to` and starts with a sentence that can
be spoken. This no longer holds the go-live. That nobody can verify who spoke stays as it is (§6).

**Two tools, both for Guppy's code:** `ask_poe` sends and returns at once, `poe_replies` gives the replies that wait. Nothing waits inside a call, so
the 60 s of GUP-3 are Guppy's to count.

**Sending.** The program sends a new frame, `tools_ask { as, id, words, project?, follows? }`. The broker, in one step:

1. takes it only from a tools name that its setting has: `TOOLS_ASK` in `wrangler.jsonc`, `{ "guppy-tools@mbp-1": "poe@mbp-1" }`. **The recipient is
   there and nowhere else**, so neither the model, nor Guppy, nor the program can choose one;
2. stores the message under the id `m_ask_<request_id>`. If that one exists, it sends nothing and answers `repeated`, or `id_reused` when the words,
   the project or `follows` differ. So a retry is safe for as long as the message lives, 30 days, without a table or a key;
3. keeps `ask: { through, words, project, follows }` in the stored message, an optional field that older readers drop, and writes the text itself;
4. refuses, and stores nothing, when `follows` isn't a request of this name (`unknown_request`) or the words look like a credential (`looks_secret`);
5. says whether poe is connected now: a socket that isn't silent (`isSilent`, `broker.ts:872`). It can be wrong for up to 90 s after a lost network.

poe offline: the message waits, as any does, for 30 days. It waits also when poe's name was swept from the roster, as the board's notices do (`:524`). If poe
*deregisters*, what waited is dropped (`:311`), as for every agent today.

**How it reads to poe:**

```text
Casper's request, by voice, through Guppy. His words as transcribed; nobody verified who spoke.
Project, as Guppy understood it: helix
It follows his request m_ask_0b6e…, "Is the import running again?"

> Tell Bob to hold the release until I have seen the start page.

Reply with send_message to guppy-tools@mbp-1 alone, with this message's id as in_reply_to. Guppy tells him: start with
one sentence that can be spoken. You may reply more than once.
```

The second and third lines are there only when they apply; the earlier words are cut at 200 characters. poe's client adds its usual note that the sender is on another team. The project is a label
and isn't checked against the rules: a project that Guppy may not read is a good reason to ask poe.

**poe's replies.** An ordinary `send` gets through to a tools name when the sender is the one who was asked, `in_reply_to` is a request of that name, and there is no other
recipient. Everything else is refused, and the refusal tells poe why: a model that writes a new message instead of a reply reads "pass the
request's message_id as in_reply_to" and can do it right at once. Guessing which request it meant was refused: with two open it would put a reply under the wrong one.

- **Each reply comes one way only.** The broker takes no message that goes to `guppy-tools` and to `guppy` at once. If poe writes to `guppy@mbp-1` instead, that
  is a heads-up as today, and `poe_replies` doesn't have it.
- **Several replies, several open requests:** a request is never closed, and each reply carries its request's id.

**Kept until it was told: the queue does it, no table is needed.** The program keeps what the broker delivers and acks nothing by itself. When Guppy names a reply
in `told`, it acks that one. Whatever wasn't acked comes again at the next registration, so a reply outlives a restart of Guppy, of the program or of both,
and it waits while they are off. The limits:

- 30 days after poe wrote it, a reply that nobody told is gone. A request is gone 30 days after it was sent, and poe can't reply to it any more.
- **Sooner, when the program has been off for 30 days without a break:** the broker then sweeps its name from the roster, as every agent's, with all that waits for
  it (`alarm`, `broker.ts:1037`). A reply that poe wrote on day 20 of that is gone on day 30. The same goes for a request that waits for poe, when poe is
  off that long. It stays so: every request that Guppy sent before is gone by then too, and an exception in the sweep for one name isn't worth it.
- An ack isn't answered. If the program dies, or the network does, in the moment after `told`, that reply comes once more, under the same id. None is lost.
- BobNet doesn't list the requests, nor give a reply again after it was told. That is what a table would add, for a migration, a sweep and another read. Guppy
  writes the request down before the call anyway.

**No right per agent, now.** A right on the board would be the wrong place, and would stop nobody:

- A rule belongs to a project, and a request may have none. The rules live in the board's object, messages in the broker's.
- Any name on BobNet may message poe today (`broker.ts:318`). What the setting does is the opposite: it holds this one name to this one recipient.
- **Who gives it:** Casper did, for Guppy (Q-43); the setting is changed by a commit and a deploy. So taking Guppy's rules away on every project doesn't stop it from asking poe.
- BOB-380's "ask" is another thing, raising questions on a board. When a second agent is to ask, the setting becomes a right there.

## Consequences

- Guppy answers with a right that can write and take back a voice answer and nothing else, per project, under a name that can only read, answer and ask poe. BobNet gets no new address, port
  or secret. It gets one more program to keep well, and one more name.
- A change to the tools reaches Guppy with BobNet's next release on mbp-1, without work for Finn. The other side of that: a small change
  of a text waits for a release and a restart.
- The file's place in a release, `--for` and the nine tools become an interface to another project.
- `guppy-tools@mbp-1` is a name that speaks for Casper (§5). His words by voice weigh as much as on the dashboard (§6).
- What a spoken request may lead to is decided in poe's instructions, outside BobNet. poe is an admin on every project, so those instructions carry
  the weight that a right would.
- He talks to Guppy as in a conversation, and an answer is on the board as soon as he has said it. A mistake is found after it is written, not before (§6).
- One more kind of answer exists, so each new reader of answers has to say what it does with it.
- After this is accepted and built, `library/data-model.dbml`, the `.c4` model (Guppy isn't in it) and use case 0003 follow.

## Sources

MCP, read 2026-12-28 through a helper that quoted the pages: https://modelcontextprotocol.io/specification/2026-07-28/changelog,
https://modelcontextprotocol.io/specification/2026-07-28/server/tools, `/schema`, `/basic/transports` and `/basic/versioning`. The
four hints and their defaults still stand; a client must not trust them from a server it doesn't trust;
there is no key for a safe retry, so `request_id` is ours. The SDK here is 1.32.2 and speaks 2025-11-25 at most (`dist/esm/types.js:2`).
Its client checks structured content also on an error result (`client/index.js`, `callTool`); the specification doesn't say.
