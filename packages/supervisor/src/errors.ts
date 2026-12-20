/**
 * An error's `code`, when it is a string: the broker's and ours are, but not every error's. A
 * DOMException's is a number (a send on a connecting WebSocket: 11), and a cast that read it as a
 * string took the supervisor down (BOB-352).
 */
export function errorCode(err: unknown): string | undefined {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}
