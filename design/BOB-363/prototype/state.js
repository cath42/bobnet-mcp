// What the prototype's bar sets, and what he answers while he tries it. Not part of the design.
export const S = { view: "full", helix: "now", problems: "on", week: "hot", conn: "live", weigh: "raw", span: "30", project: "all", capture: "ok", library: "fresh" };
export const DEFAULTS = { ...S };
try { Object.assign(S, JSON.parse(sessionStorage.getItem("bob363") ?? "{}")); } catch { /* private mode: the defaults */ }
export const keep = () => { const { answered, more, ff, ft, tf, ...rest } = S; try { sessionStorage.setItem("bob363", JSON.stringify(rest)); } catch { /* not kept */ } };
S.answered = new Map();
/** Lists he has unfolded, and the filters he set: until a reload. */
Object.assign(S, { more: new Set(), ff: "all", ft: "", tf: "all" });
