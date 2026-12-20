# rc.69 opened (Mario w_0fb66e93, 2026-12-20)

poe's brief (Casper's "Yes"): build and test the next release, install nothing.

| Item | Board | What |
|---|---|---|
| 1 crash fix | BOB-352 (bug) | supervisor crash 06:49Z |
| 2 SDK pin | BOB-353 (chore) | claude-agent-sdk 0.3.312 -> latest, drift check in release steps |
| 3 crash alert | BOB-354 (task) | one wake message to poe after an unplanned restart that ended workers |

## Item 1 cause (established from code + log, reproduced in Node)
1. Broker slow: re-registers in `Connection.onWelcome` (packages/client/src/connection.ts) time out 15 s each, serially.
2. The socket drops mid-loop (06:48:57.429, 1006). `onClose` sets `ws = null`, `ready = false`.
3. onWelcome's loop goes on: each later `sendRequest` does `this.ws!.send` on null -> the
   "Cannot read properties of null (reading 'send')" flood (same bug, belongs in this fix).
4. The loop ends and sets `ready = true` on the dead socket ("connected" logged 50 ms after the drop).
5. The scheduled reconnect puts a CONNECTING socket in `this.ws`, while `ready` is still true.
   A board report's `sendRequest` calls `ws.send` on it: Node throws `DOMException InvalidStateError`,
   whose `code` is the number 11 (checked: `node -e` on Node 24).
6. `flushBoardReports` catch: `code?.slice(0, 40)` on 11 -> TypeError. `flushOutbox` runs it in a
   `void (async () => { try … finally … })()` with no catch -> unhandled rejection -> Node exits.

## Today's 14:19Z disconnection (poe's question)
Same welcome path: ~40 identities re-registered one by one, each waiting up to 15 s on a slow broker,
so the supervisor reads "Not connected" for minutes (14:19:26 drop -> 14:23:08 connected), and the
14:22:50 null-send lines show a drop mid-welcome again.
