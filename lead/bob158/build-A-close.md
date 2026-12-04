# BOB-158 build A: close

Mario, 2026-12-03. Session BOB-158 build A (R4). Need: **none**.

## Done
- Casper accepted ADR 0021 as written, with its own `config` grant (Q-31 a, 2026-12-03). That unheld both builds.
- Luigi (w_36177a6d, opus/medium) built BOB-306..312 and landed them on v2 as **6134115**, with typecheck and
  tests green. His evidence for each task is in his handoff,
  `~/.local/state/bobnet/handoffs/bobnet/w_36177a6d.md`.
  - **Wire:** the `config` and `config_show` ops and the `RemoteConfig` event, all additive.
  - **Grant:** `remote.*.config: true`, which `upgrade` never implies. Both tools are orchestrator-only, so a lead
    is refused.
  - **Change:** a patch keeps the file's comments, a whole file needs a sha256 `base`, and the size caps hold.
  - **Checks:** the §5 key classes, plus a test that fails on any key not in the table. Start's preflight runs on
    the new text.
  - **Show:** `config_show` redacts env values.
  - **Tools:** both tools, a `remote:config` audit line for each step, and the staged file and marker left at
    `waiting`.
- **My read of the diff:** the grant, the tool surface and the lead refusal are as designed. Toad's review covers
  the rest (one review over A and B).

## Deviations for Toad's review
From Luigi's handoff:
1. **`projects.*.cleanup` classed `casper`:** its runner deletes folders outside the repo.
2. **`usage_hold_at` classed `poe`:** BOB-321 added the key after the design.
3. **Unknown keys refused:** they aren't classed.
4. **Message size:** a whole file sent to another laptop must fit one message (~15 KB, the 16 KB body limit).
   Over that, the op says to send a patch, and `config_show` truncates.

The rest are small:
- A list index may append.
- The marker carries `class`.
- Superseding a waiting change is already in. Refusing config and upgrade against each other is left for B1.
- The `preflight()` CLI now loads the policy and checks the cleanup paths, as start does.

## Board (Peach)
- BOB-306..312 go to In Review. The review over both builds accepts them.
- BOB-313..318 go from Draft to Ready.

## Next
1. Build B: Luigi, BOB-313..318.
2. Review A: Toad, over both builds. He also marks ADR 0021 accepted.
3. Then rc.65.
