// Preloaded into the program (`node --import`): every wait of 10 s or more passes 20 times as fast, so a test sees the
// minutes of ADR 0023 §1 go by. Shorter ones, the 8 s in which a call must answer among them, stay as they are.
const faster = (real) => (f, ms = 0, ...args) => real(f, ms >= 10_000 ? ms / 20 : ms, ...args);
globalThis.setTimeout = faster(globalThis.setTimeout);
globalThis.setInterval = faster(globalThis.setInterval);
