# Confirm advance

Confirm advance shows a lender note whose digits are re-checked by code, then Prepare advance marks the demo packet ready.

## Sub-features

- `confirm-note` renders the lender note with verification footer.
- `confirm-prepare` fires the prepare toast with amount and demo rail.

## How to get to it (user POV)

- Choose the chip `Confirm`.
- Choose step `Send`.
- From simulate, click `Request <n> USDC`.

## Driving it with verify-ojadesk

Preconditions:

- Doctor ok; reset; Demo on; trader `strong`.
- Prefer arriving via Simulate → Request so `lastAdvanceAmount` matches the note.

- **Open confirm.** Run `… click-chip "Confirm"` (or Request from sim). Body includes score / max / fee / total due language.
- **Prepare.** Run `… click-button "Prepare advance"`. Toast: `Advance packet ready` with USDC amount and demo settlement rail.
- **Proof.** Screenshot + body under `artifacts/verify-ojadesk/confirm/` showing note and toast/banner.

## Gotchas

- Verification footer must match engine facts — invented digits should not verify.
- Prepare does not settle on-chain; proof is the toast/banner only.
