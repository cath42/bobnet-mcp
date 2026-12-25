// Backticks in an ask's words (BOB-401; design/BOB-363/spec.md, 2.5): a pair of them is code, on the page's own `h`, so
// whatever an agent wrote only ever becomes text. No other Markdown is read, and a command is never read at all: it is
// shown as it runs.

/** One backtick, its words, one backtick, in one paragraph. An odd one, two together and a fence of three are left as typed. */
const PAIR = /(?<!`)`(?!`)((?:[^`\n]|\n(?![^\S\n]*\n))+)`(?!`)/;
/** A block between two fences of three, each on its own line; a word after the first (its language) isn't shown. */
const FENCE = /^[^\S\n]{0,3}```[^`\n]*\n([\s\S]*?)(?:(?<=\n)|\n)[^\S\n]{0,3}```[^\S\n]*(?:\n|$)/m;

/** A flag, a name or a short path is never broken over two lines; a longer one, and a command, break where they must. */
const SHORT = /^\S{1,24}$/;

/** `pattern`'s parts of a text: what is between them through `rest`, what they hold through `make`. */
const parts = (text, pattern, make, rest) => String(text ?? "").split(pattern).map((x, i) => (i % 2 ? make(x) : x && rest(x))).filter((x) => x !== "");

export function ticksOn(h) {
  /** An ask's text, an option, a recommendation, a reason: a pair of backticks as code. */
  const ticks = (text) => parts(text, PAIR, (x) => h("code", { class: SHORT.test(x) ? "tick one" : "tick" }, x), (x) => x);
  /** The same for an ask's context, where a fence of three is a block. */
  const ticksAndBlocks = (text) => parts(text, FENCE, (x) => h("pre", { class: "tick" }, h("code", null, x)), (x) => ticks(x.replace(/\n$/, "")));
  return { ticks, ticksAndBlocks };
}
