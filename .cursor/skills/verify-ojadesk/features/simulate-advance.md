# Simulate advance

Simulate advance lets an eligible shop drag an amount; fee, risk, and repayment update in the browser with zero extra model calls, then Request opens confirm.

## Sub-features

- `sim-open` opens the advance instrument for the current max.
- `sim-slider` recomputes fee/risk on drag.
- `sim-request` sends `Confirm advance request for <n> USDC`.

## How to get to it (user POV)

- Choose the chip `Simulate advance`.
- Choose step `Advance`.
- From an eligible desk, follow the suggested Next chip.

## Driving it with verify-ojadesk

Preconditions:

- Doctor ok; reset; Demo on; trader `strong` (eligible with max > 0).
- Ineligible traders (`new`, `warned`) must show a blocked/empty advance path — do not weaken the journey.

- **Open sim.** Run `… click-chip "Simulate advance"`. Expect a range input and fee/risk copy, or a blocked empty state if ineligible.
- **Drag.** Locate `input[type=range]`, set value toward max, dispatch input/change. Observable: Request button label amount updates.
- **Request.** Click `Request <n> USDC` (or chip `Confirm`). Confirm screen loads.
- **Proof.** Screenshot + body under `artifacts/verify-ojadesk/sim/` showing amount and fee/risk.

## Gotchas

- Slider recomputes client-side — waiting on network after drag is wrong.
- Cap comes from `computeShopCredit`; do not assert a hardcoded max across traders.
