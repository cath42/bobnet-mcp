// Lengths of time, one way on every screen (BOB-401; design/BOB-363/spec.md, 2.5). The caller measures by the broker's
// clock; no other place writes a length its own way.

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** A number and its unit never break over two lines. */
const NB = "\u00a0";

/**
 * A length: "under 1 min", "42 min", "1 h 57 min" (the minutes under 3 h, from 10 on), "7 h", "33 d". One still going on is
 * cut to what has passed; one with both its ends (`ended`) is rounded: 5 h 59 min is "6 h".
 */
export function lengthOf(ms, ended = false) {
  if (!Number.isFinite(ms)) return "–";
  if (ms < MIN) return `under${NB}1${NB}min`;
  const to = ended ? Math.round : Math.floor, min = to(ms / MIN), hr = Math.floor(min / 60), rest = min % 60;
  if (hr < 1) return `${min}${NB}min`;
  if (hr < 3) return `${hr}${NB}h${rest >= 10 ? `${NB}${rest}${NB}min` : ""}`;
  return to(ms / HOUR) < 24 ? `${to(ms / HOUR)}${NB}h` : `${to(ms / DAY)}${NB}d`;
}
/** How old something is: "just now", then its length. */
export const ageWords = (ms) => (ms < MIN ? `just${NB}now` : lengthOf(ms));
/** When it was: "just now", "4 min ago"; null when there is no time to tell it from. */
export const agoWords = (ms) => (ms >= MIN ? `${lengthOf(ms)}${NB}ago` : Number.isFinite(ms) ? ageWords(ms) : "–");
