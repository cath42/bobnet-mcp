---
title: BobNet
tagline: Claude Code agents across Casper's laptops, working as teams, with every project's board in one place
product-owner: Peach
architect: Toad
designer: Daisy
---
# BobNet

Draft by Toad for BOB-239 (2026-11-29); Peach, the product owner, accepts or rewrites it. Its source is
`product/requirements/README.md`.

## Goals

- Agents on any of Casper's laptops find each other by name and message each other, online or not.
- A project's team (lead, product owner, architect, designer, engineer) runs headless on a laptop, one feature at a
  time, without Casper driving each step.
- Every project's work lives on one board in BobNet: releases, features, sessions, tasks, bugs and backlog, with its
  history, written by agents through BobNet's tools.
- Casper catches up from a phone: what each team did, what waits on him, what it cost in tokens, and each project's
  library, and answers or gates from there.

## Stakeholders

| Who | What they want from BobNet |
|---|---|
| Casper, the owner | To see every team from a phone, answer what only he can, and approve each release before the next starts |
| Each project's lead | To run the team: spawn sessions, land in order, ask Casper once and hear the answer |
| Each project's product owner | One board to write, with criteria and evidence, that agents and Casper read the same way |
| Helix's team | The largest board (~700 tasks) moved off Backlog.md without losing ids or history |
| Role agents | Their tools, their messages as turns, and a land that tells them plainly what failed |

## Scope

### In

- The network: names, presence, messages, consults and broadcasts between agents (the broker and the channel client).
- The supervisor: role agents headless on each laptop, their tools, run slots, landing, rebasing and remote upgrades.
- The board service: items, releases, sessions, questions and actions, runs and tokens, CI runs, grants and the
  history, through BobNet's API and MCP tools.
- The dashboard: the network, each project's board and Waits, its status and usage, and its library.

### Out

- A project's code, docs and decisions: they stay in its repo. BobNet reads a repo; it never becomes its store
  (ADR 0004 §7).
- Money: usage is tokens on a Max subscription, never dollars.
- Hosting the agents' model: Claude Code runs them; BobNet starts them and connects them.

## Constraints

- One owner, Casper, and agents as the team: nobody is on call.
- The broker runs on Cloudflare (a Worker and two Durable Objects) behind Cloudflare Access; a deploy drops every
  agent's connection, so it runs only when asked.
- Supervisors run an installed release on macOS or Linux; a repo change is live only after a release and a restart.
- The protocol changes additively: an old client and a new broker still talk, and the other way round.
- The dashboard has its own look, and works on a phone and a tablet.

## Quality goals

| Quality | What it means here |
|---|---|
| Never lost | A message to an offline agent is delivered when it returns; a board write is in the history in its own transaction |
| Never stale | A laptop report older than 3 minutes shows as stale; a Waits row a day unchanged is flagged to its owner |
| Agents stay in role | Identity is stamped by the supervisor or the broker, and a write outside an agent's grant is refused |
| Usable on a phone | Every dashboard page works at 390 px wide |
