import type { Envelope } from "@bobnet/protocol";
import { z } from "zod";

/** How many told ids are remembered, for those that the broker brings again. */
const TOLD_MAX = 2_000;
const RequestMessage = z.templateLiteral(["m_ask_", z.uuid()]);

/** One reply that he hasn't been told, as the tools give it. */
export interface WaitingReply {
  id: string;
  request_id: string;
  at: string;
  text: string;
}

/**
 * poe's replies that wait to be told, oldest first (ADR 0023 §9). The broker keeps each until it is acked and brings
 * those again at every registration, so this memory may go at any time: a reply is acked only once he was told it.
 */
export class Replies {
  private readonly waiting = new Map<string, Envelope>();
  private readonly told = new Set<string>();

  /**
   * Takes a message the broker brought. `told`: he was told it already and its ack was lost, so it is to be acked
   * again. `other`: no reply to a request, which the broker doesn't let through; it is left to the broker.
   */
  receive(msg: Envelope): "new" | "known" | "told" | "other" {
    if (this.told.has(msg.id)) return "told";
    if (this.waiting.has(msg.id)) return "known";
    if (!RequestMessage.safeParse(msg.in_reply_to).success) return "other";
    this.waiting.set(msg.id, msg);
    return "new";
  }

  /** He was told these: they leave the list. Returns those that were on it, to be acked. */
  tell(ids: readonly string[]): string[] {
    const acks: string[] = [];
    for (const id of ids) {
      // Also one that isn't here yet, told to the program before this one: it is acked when it comes.
      this.told.add(id);
      if (this.told.size > TOLD_MAX) this.told.delete(this.told.values().next().value!);
      if (this.waiting.delete(id)) acks.push(id);
    }
    return acks;
  }

  /** What waits at `now`. The broker drops a message when it expires, and so does this. */
  list(now: number): WaitingReply[] {
    for (const [id, msg] of this.waiting) if (Date.parse(msg.expires_at) <= now) this.waiting.delete(id);
    return [...this.waiting.values()].map((m) => ({ id: m.id, request_id: m.in_reply_to!.slice("m_ask_".length), at: m.created_at, text: m.body }));
  }
}
