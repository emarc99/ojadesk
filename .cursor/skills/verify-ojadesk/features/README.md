# ÒjàDesk verification map

Maintained source for verifying trader-facing behavior of ÒjàDesk. Read this index before driving, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch ÒjàDesk at `http://127.0.0.1:3010` (or the `OJADESK_URL` this run started).
- Set `OJADESK_FORCE_GOLDEN=1` and keep **Demo mode** checked so `/api/desk` streams golden Lang.
- Use a disposable Playwright profile: `OJADESK_PROFILE=.cursor/skills/verify-ojadesk/.profile`.
- Run `node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs doctor` and require `ok: true`.
- Reset shop session before each recipe: `… reset` (clears `ojadesk.shop.v1`).
- Never drive an instance that was not started by this verification run.

## Driving conventions

- Start every recipe from baseline unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names (`getByRole`, `getByLabel`) over CSS or coordinates.
- Treat chip and button labels as literal.
- Run browser actions through `verify-ojadesk.mjs`.
- Restore baseline (`reset`) after a mutating journey. Keep proof artifacts.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an ARIA snapshot and a screenshot with `ÒjàDesk` visible.
- Mutation proof includes a second desk view after `Mark paid`.
- Record the feature ID and entry point with every artifact under `artifacts/verify-ojadesk/<feature>/`.
- Report an unreachable path with the attempted command and unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 and one paragraph. Then exactly four H2s: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-ojadesk`, `Gotchas`.

## Features

- [Credit desk](./credit-desk.md) — shop standing, score, Need list, caps.
- [Record a sale](./record-sale.md) — invoice, mark paid, credit signal update.
- [Simulate advance](./simulate-advance.md) — slider, fee/risk, request.
- [Confirm advance](./confirm-advance.md) — lender note digits, prepare packet.
- [Cheat blocks](./cheat-blocks.md) — blocked self-payment / over-cap / fake customers.
