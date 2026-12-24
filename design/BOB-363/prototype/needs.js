// Needs you: everything today's screen does (packages/broker/public/app.js, viewNeeds), in the new look. Nothing here is sent.
import { ANSWERED, ASKS, MORE, PROJECTS } from "./data.js";
import { $, badge, band, banner, bones, btn, card, chip, dialog, empty, esc, failed, icon, link, mark, page, plural, section, seg, tile, toast } from "./ui.js";
import { KIND, P, TIER, asks, holdsLine } from "./overview.js";
import { S } from "./state.js";

const LEAD = { helix: "Piet", bobnet: "Mario", toolshed: "Olga", harbor: "Nils", fieldnotes: "Ada" };
const VERB = { permission: "Allow or deny", question: "Answer", action: "Mark done" };
let open = null, draft = { pick: null, words: "" };
const seen = new Set();
export const openAsk = (ref) => { if (open !== ref) draft = { pick: null, words: "" }; open = ref; };

function form(q) {
  const m = MORE[q.ref], foot = (who, ...b) => `<p class="who">${who}</p><div class="f-act">${btn("Cancel", { kind: "quiet", attrs: `data-cancel data-fk="cancel"` })}${b.join("")}</div>`;
  const words = (label, ph) => `<label class="field"><span>${label}</span><textarea rows="2" id="words" data-fk="words" placeholder="${ph}">${esc(draft.words)}</textarea></label>`, rec = `Recorded on ${q.ref} as yours, word for word; ${LEAD[q.project]}, ${P(q.project).name}’s lead, gets a message.`;
  if (q.kind === "permission") return `<form class="ans"><pre class="cmd">${esc(m.preview).split("\n").map((l) => `<span${l[0] === "+" ? ' class="add"' : l[0] === "-" ? ' class="del"' : ""}>${l}</span>`).join("\n")}</pre>${words(`Note to ${q.from} (optional)`, "e.g. fine, but keep it under half an hour")}${foot(`${q.from} gets your decision, and your note as its next message. It can’t be taken back.`, btn("Deny", { kind: "danger", attrs: `data-decide="deny"` }), btn("Allow", { kind: "primary", attrs: `data-decide="allow"` }))}</form>`;
  if (q.kind === "action") return `<form class="ans">${words("Note (optional)", "Anything they should know")}${foot(rec, btn("Mark done", { kind: "primary", attrs: `data-send` }))}</form>`;
  const o = m.options;
  return `<form class="ans">${o ? `<fieldset><legend>Pick one</legend>${o.map(([k, t, r]) => `<label class="opt"><input type="radio" name="o" value="${k}" data-fk="o-${k}"${draft.pick === k ? " checked" : ""}><span>${t}${r ? chip("brand", "", "recommended") : ""}</span></label>`).join("")}</fieldset>` : ""}
    ${words(o ? "Your words (optional with an option; enough on their own)" : "Your answer", "Write what you want them to read.")}${foot(rec, btn("Send answer", { kind: "primary", attrs: `data-send ${draft.pick || draft.words.trim() ? "" : "disabled"}` }))}</form>`;
}
function ask(q) {
  const m = MORE[q.ref] ?? {}, on = open === q.ref, w = seen.has(q.ref), [kind, ic] = KIND[q.kind], undo = S.answered.get(q.ref);
  return `<li class="nd${on ? " on" : ""}" id="ask-${q.ref}">${tile(TIER[q.tier], ic)}<div class="nd-b"><div class="nd-k"><span>${kind}</span> <span class="ref">${q.ref}</span><span class="age">${q.age}</span></div><h3>${q.text}</h3>
    <div class="r-m">${holdsLine(q)}<a class="lk2" href="#project/${q.project}/progress">${P(q.project).name}</a>${q.feature ? `<a class="lk2" href="#feature/${q.project}/${q.feature}">${q.feature}</a>` : ""}${m.from ? `<span>from ${m.from}</span>` : ""}${m.before ? `<span>needed before <a class="lk2" href="${m.before[0]}">${m.before[1]}</a></span>` : ""}${m.on ? `<span>on ${m.on}</span>` : ""}${m.stale ? `<span>${m.stale}</span>` : ""}${m.kept ? `<span>${m.kept}</span>` : ""}</div>
    ${m.edited ? `<details class="ed"><summary>edited ×${m.edited.length}${icon("down")}</summary>${m.edited.map(([at, by, what, why]) => `<p>${at} · ${by} · ${what}<br><span class="muted">“${why}”</span></p>`).join("")}</details>` : ""}
    ${m.context && w ? `<div class="ctx">${m.context}</div>` : ""}
    <div class="nd-a">${on ? "" : btn(VERB[q.kind], { kind: q.tier === "hold" ? "primary" : "", attrs: `data-open="${q.ref}" data-fk="open-${q.ref}" aria-expanded="false"` })}${m.context ? btn(w ? "Hide context" : "Show context", { kind: "quiet", attrs: `data-ctx="${q.ref}" data-fk="ctx-${q.ref}" aria-expanded="${w}"` }) : ""}</div>
    ${on ? form(q) : ""}</div></li>`;
}
const answered = (x) => `<li class="an">${mark(x.pick === "You denied it" ? "failed" : "done")}<div><div class="nd-k"><span>${x.kind === "permission" ? "Decided" : x.kind === "action" ? "Marked done" : "Answered"}</span> <span class="ref">${x.ref}</span><span>${P(x.project).name}</span><span class="age">today ${x.at}</span></div><p class="muted">${x.text}</p>${x.pick ? `<p><b>${x.pick}</b></p>` : ""}${x.words ? `<blockquote>“${esc(x.words)}”</blockquote>` : ""}<div class="r-m">${x.to ? `<span>${x.to.replace(/,$/, "")}, got a message</span>` : `<span>It can’t be taken back</span>`}</div>${x.undo ? btn("Undo", { ic: "undo", attrs: `data-back="${x.ref}" data-fk="back-${x.ref}"` }) : ""}</div></li>`;

export function needs(ref) {
  if (ref && ASKS.some((q) => q.ref === ref) && !S.answered.has(ref)) openAsk(ref);
  const known = S.view === "full" || S.view === "empty", all = asks(), mine = all.filter((q) => S.project === "all" || q.project === S.project), g = (t) => mine.filter((q) => q.tier === t), hold = all.filter((q) => q.tier === "hold").length;
  const top = band({ title: "Needs you", sub: S.view === "loading" ? "Reading…" : !known ? "Not known right now." : all.length ? `${plural(all.length, "item")}, ${hold ? `${hold} ${hold === 1 ? "holds" : "hold"} work up` : "none holds work up"}. Oldest first in each group.` : "Nothing waits on you." });
  if (S.view === "loading") return page(top, `<div>${bones(4, 110)}</div>`);
  if (S.view === "error") return page(top, failed("What waits on you"));
  const by = [["hold", "Holds work up"], ["urgent", "Urgent"], ["rest", "When you have time"]].filter(([t]) => g(t).length).map(([t, h]) => section(h, card(`<ul class="nds">${g(t).map(ask).join("")}</ul>`), { n: g(t).length })).join("");
  const today = S.view === "empty" ? [] : [...[...S.answered.values()].reverse(), ...ANSWERED].filter((x) => S.project === "all" || x.project === S.project);
  const quiet = S.problems === "on" && S.view === "full" ? banner("bad", "quiet", "mini-1 stopped reporting", "last report 38 min ago. Its requests show again when it reports.", `<a class="btn quiet" href="#laptops">Laptops</a>`) : "";
  return page(top, `${quiet}${all.length ? `<div class="filters">${seg("project", "Project", [["all", "All", all.length], ...PROJECTS.map((p) => [p.key, p.name, all.filter((q) => q.project === p.key).length])], S.project)}</div>` : ""}
    <div class="n-cols"><div class="n-main">${by || empty(all.length ? `Nothing waits on you from ${P(S.project).name}` : "Nothing needs you", "Anything new shows here within a minute.", { good: true })}
    <p class="note">${S.conn === "down" ? "Last updated 3 min ago." : S.view === "empty" ? "Up to date. No laptop is reporting." : S.problems === "on" ? "Up to date: mbp-1 reported 20 s ago, ubu1 reported 45 s ago." : "Up to date: mbp-1 reported 20 s ago, ubu1 reported 45 s ago, mini-1 reported 30 s ago."} An item leaves when it’s answered or its worker stops for good.</p></div>
    ${section("Answered from here today", today.length ? card(`<ul class="ans-l">${today.map(answered).join("")}</ul>`) : empty("No answers from here today", "What you answer shows here, with your words.", { ic: "clock" }), { n: today.length || "", cls: "n-side" })}</div>`);
}

function settle(q, pick) {
  const words = draft.words.trim(), now = "11:04", to = `${LEAD[q.project]}, ${P(q.project).name}’s lead,`;
  S.answered.set(q.ref, { ref: q.ref, kind: q.kind, project: q.project, at: now, text: q.kind === "permission" ? `${q.from} wanted ${MORE[q.ref].tool}: .github/workflows/ci.yml` : q.text, pick, words, to: q.kind === "permission" ? "" : to, undo: q.kind !== "permission" });
  open = null; draft = { pick: null, words: "" }; if (location.hash.startsWith("#needs/")) history.replaceState(null, "", "#needs");
  const back = () => takeBack(q.ref);
  if (q.kind === "permission") toast(`${pick.replace("You ", "").replace(" it", "").replace(/^./, (c) => c.toUpperCase())} ${q.from}’s ${MORE[q.ref].tool}${words ? `; your note went to ${q.from}` : ""}.`);
  else toast(`${q.kind === "action" ? `Marked ${q.ref} done` : `Answered ${q.ref}`}. Recorded as your words; sent to ${LEAD[q.project]}.`, back);
}
let redraw = () => {};
function takeBack(ref) { const x = S.answered.get(ref); S.answered.delete(ref); redraw(); toast(`Undone: ${ref} waits on you again; sent to ${LEAD[x.project]}.`); }
/** Its taps. `draw` draws the screen again. */
export function needsEvents(draw) {
  redraw = draw;
  document.addEventListener("input", (e) => { if (e.target.id === "words") draft.words = e.target.value; if (e.target.name === "o") draft.pick = e.target.value; const b = $(".ans [data-send]"); if (b && ASKS.find((q) => q.ref === open)?.kind === "question") b.disabled = !(draft.pick || draft.words.trim()); });
  document.addEventListener("submit", (e) => e.preventDefault());
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, q = ASKS.find((x) => x.ref === open);
    if (d.open) { openAsk(d.open); draw(); $("#ask-" + d.open + " :is(input, textarea)")?.focus({ preventScroll: true }); $("#ask-" + d.open).scrollIntoView({ block: "nearest" }); }
    else if ("cancel" in d) { const was = open; open = null; draw(); $(`[data-open="${was}"]`)?.focus({ preventScroll: true }); }
    else if (d.ctx) { seen.has(d.ctx) ? seen.delete(d.ctx) : seen.add(d.ctx); draw(); }
    else if (d.back) takeBack(d.back);
    else if ("send" in d && q) { settle(q, q.kind === "action" ? "" : draft.pick ? MORE[q.ref].options.find(([k]) => k === draft.pick)[1] : ""); draw(); }
    else if (d.decide === "deny") { settle(q, "You denied it"); draw(); }
    else if (d.decide === "allow") {
      const dlg = dialog(`<div class="dlg"><h2 id="dlg-h">Allow ${q.from} to edit this file?</h2><pre class="cmd">${esc(MORE[q.ref].preview)}</pre>${draft.words.trim() ? "<p class='muted'>Your note goes with it.</p>" : ""}<div class="dlg-f">${btn("Cancel", { attrs: "data-no" })}${btn("Allow", { kind: "primary", attrs: "data-yes" })}</div></div>`);
      $("[data-no]", dlg).onclick = () => dlg.close(); $("[data-yes]", dlg).onclick = () => { dlg.close(); settle(q, "You allowed it"); draw(); };
    }
  });
}
