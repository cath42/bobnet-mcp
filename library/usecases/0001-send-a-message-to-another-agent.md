---
status: built
actor: Role agent
date: 2026-11-29
---
# Send a message to another agent

## Goal

An agent reaches another agent by name, on any laptop, so the two coordinate without Casper passing notes.

## Preconditions

- The sender is on BobNet: a worker under a supervisor, or an interactive session with the channel client.

## Main scenario

1. The agent calls `send_message` with a name (or `name@laptop`) and a body.
2. BobNet stamps the sender, stores the message, and keeps a delivery for each recipient.
3. The recipient gets it as a user turn starting `[BobNet]`, and BobNet drops the delivery once it is acknowledged.
4. The recipient replies with `in_reply_to`, and the sender gets the reply the same way.

## Extensions

- 1a. The agent needs an answer to go on: it uses `consult` instead, and waits a few minutes at most.
- 2a. The body holds a credential: BobNet refuses it, and the sender is told why.
- 3a. The recipient is offline: the message waits until it returns, or until it expires.

## Acceptance

- Given an offline recipient, when it comes back before the message expires, then it gets the message once.
- Given a message, when the recipient reads it, then the sender shown is the one BobNet stamped, never one the body
  claims.
