// The dashboard's addresses: where a project's page, its tabs and its library are, and where a link from before them
// goes (BOB-372; design/BOB-363/spec.md, "Old links"). Nothing here reads the page: what it needs to know is given.

/** A project's page's tabs, in order: the address's word and the page's. */
export const TABS = [["progress", "Progress"], ["roadmap", "Roadmap"], ["features", "Features"], ["triage", "Triage"]];

/** A tab of a project's page: `#project/<key>/<tab>`, and `/edit` with Casper's gates on. */
export const tabHref = (key, tab, edit = false) => `#project/${key}/${tab}${edit ? "/edit" : ""}`;
/** Where a project's name goes: its Progress. */
export const projectHref = (key) => tabHref(key, "progress");

/** The library's address: `#library/<key>[/<section>[/<item>[/<focus>]]]`. */
export const libHref = (key, sec, item, focus) =>
  `#library/${key}${sec ? `/${sec}` : ""}${sec && item ? `/${encodeURIComponent(item)}` : ""}${sec && item && focus ? `/${encodeURIComponent(focus)}` : ""}`;

const SESSIONS_MOVED = "Sessions moved: who ran is on each project's Progress; laptops and agents are under Agents.";

/**
 * Where a link from before these addresses goes, as `{ to, toast? }`; null for one that stands, and for one that waits
 * for the projects to be read. `projects`: the service's, null until read; `last`: the project last looked at, or the
 * first, null while neither is known. A `%` that decodes to nothing is taken as it is; the filters (`?weigh=1`) are kept.
 */
export function oldLink(hash, { projects, last }) {
  const [path, query] = hash.replace(/^#/, "").split("?");
  const [v, a, b, ...rest] = path.split("/");
  const to = (href) => ({ to: `${href}${query ? `?${query}` : ""}` });
  const tab = (key, name, edit = false) => (key ? to(tabHref(key, name, edit)) : null);
  if (v === "now" || v === "projects") return to("#overview");
  if (v === "sessions") return { ...to("#overview"), toast: SESSIONS_MOVED };
  if (v === "waits" || (v === "status" && a === "needs")) return to("#needs");
  // A project's Status had its sections as a third part: its Progress has them all.
  if (v === "status") return to(a ? tabHref(a, "progress") : "#overview");
  if (v === "ask") return to(a ? `#needs/${a}` : "#needs");
  if (v === "rules") return to("#laptops");
  if (v === "roadmap" || v === "features" || v === "triage") return tab(a || last, v, b === "edit");
  if (v === "project") {
    if (a && b === "library") return to(`#library/${[a, ...rest].filter(Boolean).join("/")}`);
    return TABS.some(([t]) => t === b) ? null : tab(a || last, "progress");
  }
  if (v === "library" && !a) return last ? to(libHref(last)) : null;
  if (v === "feature" && !a) return tab(last, "features");
  if (v === "feature" && !b) {
    if (projects?.some((p) => p.key === a)) return tab(a, "features");
    let ref = a;
    try { ref = decodeURIComponent(a); } catch {}
    const p = projects?.find((x) => ref.startsWith(`${x.prefix}-`)) ?? projects?.find((x) => x.draft_prefix && ref.startsWith(`${x.draft_prefix}-`));
    if (p) return to(`#feature/${p.key}/${ref}`);
  }
  return null;
}
