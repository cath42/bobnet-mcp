# BobNet

BobNet connects Claude Code agents across Casper's laptops: a broker on Cloudflare (`packages/broker`,
with the dashboard in `public/`), a channel client each agent runs (`packages/client`), the wire
protocol (`packages/protocol`), and the supervisor that runs role agents headless on a laptop
(`packages/supervisor`). Projects such as Helix run their teams on it, and so does this one.

This file is loaded for every role. Your own rules are in your role's folder:

| Role | Name | Folder | Owns |
|---|---|---|---|
| Lead, orchestrator | Mario | `lead/` | the plan, who works on what, landing order, releases |
| Product owner | Peach | `product/` | requirements, the board (BobNet's `board_*` MCP tools), acceptance |
| UI/UX designer | Daisy | `design/` | how BobNet looks and behaves on screen: specs, prototypes |
| Architect | Toad | `architecture/` | ADRs, the protocol and data model, how the parts fit |
| Full-stack engineer | Luigi | `packages/` | the code: broker, dashboard, client, protocol, supervisor |

## Ground rules

- **BobNet runs the team that builds it.** The live supervisor runs an installed release
  (`~/.local/share/bobnet/<tag>`), not this repo. A repo change is live only after a release and a
  restart. Never touch `~/.config/bobnet`, `~/.local/share/bobnet`, `launchctl` or the plist:
  releases are Mario's, restarts are poe's, the config is Casper's.
- **The broker is production.** `wrangler deploy` (`pnpm run deploy` in `packages/broker`) runs only
  when Casper asks for that deploy. Agents stay connected through one: none of
  ten on 2026-12-25 cut mbp-1's supervisor, broker code changes included (its log; GUP-49).
- **One role per worktree.** You work in `~/Code/bobnet-mcp-<you>`, on your branch `<you>/work`. The
  line is `v2` (not `main`, which is the v0.1 release). Commit, then call the `land` tool: it runs
  `pnpm -r typecheck`, `pnpm -r test` and pushes to `v2`, in the run slot. Never push, fetch or
  rebase yourself; call `rebase`.
- **A commit that fixes a bug ends with the trailer `Fixes: BOB-n`** (ADR 0011): the land reports it,
  and the bug shows "fix landed" on Waits until Peach closes it.
- **Files record, messages coordinate.** Put what you produce in your folder and send the path.
- **Usage is tokens, never dollars** (a Max subscription), in the UI and in reports.
- **The dashboard has its own look** (`packages/broker/public/style.css`), never another product's,
  and works on a phone and a tablet.
- **Boards live in BobNet** (Casper, 2026-11-13; `product/requirements/README.md`, C1, C2, C5).
  Every project's board is typed records in the broker's database, read and written through
  BobNet's API and MCP; Backlog.md is retired. A project's product owner writes its board, its
  releases included (create, edit, order, close, reopen; BOB-189, Casper's Q-14 "yes", 2026-11-23);
  Casper keeps the release gates (scope, order, close) on the dashboard too, and anything else from
  the UI is a request to that project's PO. BobNet's own board moved on 2026-11-15 (BOB-14; `product/BOARD.md`). Until Helix has
  moved (BOB-9), its board is still Backlog.md in its repo, written only by its PO, never by BobNet.
- Questions only Casper can answer go to Mario, who asks Casper. Peach asks Casper directly about
  requirements, in Peach's own conversations.
