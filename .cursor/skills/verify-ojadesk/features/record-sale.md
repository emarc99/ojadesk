# Record a sale

Record a sale stages a code-checked invoice from plain language, then Mark paid locks it into the shop credit record.

## Sub-features

- `sale-stage` parses a sale prompt into invoice lines with NGN totals and USDC.
- `sale-mark-paid` appends a receipt to `extraSales` and returns to the desk.
- `sale-signal` shows an updated credit signal after the paid sale.

## How to get to it (user POV)

- Choose the chip `Record a sale`.
- Choose step `Sale` in the credit-steps nav.
- Type a sale into the ask box (e.g. `2 bags of rice 48000 each`) and Ask.

## Driving it with verify-ojadesk

Preconditions:

- Doctor ok; session reset; Demo on; trader `strong` or `average`.

- **Stage invoice.** Run `… click-chip "Record a sale"`. Wait until invoice / line / naira language appears. Capture `artifacts/verify-ojadesk/sale/staged.png`.
- **Mark paid.** Run `… click-button "Mark paid"`. Toast or banner indicates the sale locked; desk reloads.
- **Confirm record.** Run `… click-chip "How's my shop?"` and snapshot. Proof: desk reflects an extra sale vs baseline, or toast `Sale locked into the record`.
- **Proof.** Keep staged + after-paid screenshots and body text under `artifacts/verify-ojadesk/sale/`.

## Gotchas

- Without a staged invoice, Mark paid shows an error — do not treat that as a successful lock.
- Sale prompts that also match desk/advance keywords skip staging; use the chip wording.
- FX rate is owned by code (`1550` NGN/USDC in demo) — assert USDC from that, not the model.
