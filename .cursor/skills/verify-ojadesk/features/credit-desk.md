# Credit desk

The credit desk shows where the shop stands: score, Need checklist, volume/ladder caps, and whether an advance is available — computed by the credit engine, not the model.

## Sub-features

- `desk-open` loads the desk for the selected trader.
- `desk-strong` shows Mama Bisi as eligible with a positive max advance.
- `desk-new` shows New stall as blocked until sales/customers clear.
- `desk-warned` shows Risky Mart paused for linked-wallet risk.

## How to get to it (user POV)

- Open the app (auto-loads desk on hydrate).
- Choose the chip `How's my shop?`.
- Choose step `Shop` in the credit-steps nav.
- Change `Trader profile` in Settings (reloads desk).

## Driving it with verify-ojadesk

Preconditions:

- Doctor reports `ok: true` at `OJADESK_URL`.
- Session reset; Demo mode on.
- Trader `strong` selected unless a sub-feature names another.

- **Open desk.** Run `node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs drive-desk`. Body text mentions Mama Bisi (or the selected shop), score/Need/advance language, and brand `ÒjàDesk`.
- **Chip entry.** Run `… reset`, `… select-trader strong`, `… click-chip "How's my shop?"`, then `… snapshot artifacts/verify-ojadesk/desk/aria.txt` and `… screenshot artifacts/verify-ojadesk/desk/screen.png`.
- **New stall.** Select trader `new`, open desk. Observable: Need items incomplete / no eligible advance.
- **Warned.** Select trader `warned`, open desk. Observable: linked-wallet / advances paused warning.
- **Proof.** Artifacts under `artifacts/verify-ojadesk/desk/` show brand + credit signals for the trader under test.

## Gotchas

- First paint streams golden Lang — wait ~1–2s after chip clicks before asserting text.
- `Trader profile` lives inside closed Settings `<details>` — `select-trader` seeds `ojadesk.shop.v1` then reloads; do not click the hidden `<select>` cold.
- Trader change clears `extraSales`; do not expect prior marked sales to survive a profile switch.
- Live mode needs `THESYS_API_KEY`; verification defaults to Demo / golden.
