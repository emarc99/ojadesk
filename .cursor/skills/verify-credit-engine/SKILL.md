---
name: verify-credit-engine
description: "Formally check ÒjàDesk credit-engine money invariants (eligibility gates, max advance cap, 5% fee, repayment clearance) over an exhaustive shop grid. Use when changing src/lib/credit-engine.ts, shop eligibility, ladder caps, fees, or advance simulation — before trusting UI or golden screens."
---

# Verify credit-engine invariants

## Property (plain sentence)

A shop may draw an advance only when it has at least 5 sales and 3 unique customers, no linked-wallet flags, and no open advance; then `maxAdvance` is exactly `min(ladder step, 30% of volume)`, otherwise `0`. Every simulated amount uses a 5% fee (`FEE_BPS=500`); when an in-cap amount clears inside the engine’s 40-sale estimate bound, remaining is `0`.

## Harm if broken

A merchant is offered capital they should not get, denied capital they earned, or quoted a wrong fee / clearance path.

## Why this tool

No TypeScript model checker is installed in this repo. The check runs the **real** `computeShopCredit` / `simulateAdvance` over an exhaustive discrete grid (sales × payers × ladder step × unit size × linked × open advance) and compares each result to an independent oracle of the same constants. That is cheaper and truer to the code than a hand-written TLA+ twin.

## Coverage record

| Check | Code |
|---|---|
| Eligibility + maxAdvance | `src/lib/credit-engine.ts` → `computeShopCredit` |
| Fee, withinCap, repayment clear | `src/lib/credit-engine.ts` → `simulateAdvance` |
| Constants | `MIN_SALES`, `MIN_PAYERS`, `CREDIT_LADDER`, `MAX_ADVANCE_SHARE`, `FEE_BPS` |

Last confirmed sync commit: `703042ae790745b8ec2fb67bf7457535b588d807`  
Move this sync commit forward only after you re-run the check and confirm the oracle still describes the functions above at the new commit.

## When a change touches verified code

If the diff edits `src/lib/credit-engine.ts` (or imports that change those return shapes), run this skill before merging. Intended rule changes require updating the oracle in `scripts/check-invariants.ts` in the same change — never weaken the property to hide a bug.

## Run

From repo root:

```bash
npx tsx .cursor/skills/verify-credit-engine/scripts/check-invariants.ts
```

Pass: JSON with `ok: true` and `casesChecked` ≥ 1440, exit `0`.  
Fail: JSON with `findings` sample, exit `1`. Each finding is a short case id (`s=…,p=…,…`) plus what differed — map it back to the shop grid, not to the checker internals.

Wrapper (same thing):

```bash
node .cursor/skills/verify-credit-engine/scripts/check-invariants.mjs
```

## Tell a real bug from a modeling error

- **Real bug:** product code disagrees with the documented constants / gates in `credit-engine.ts` comments and exports. Report the counterexample shop in those terms (`sales=4`, `linked=true`, …).
- **Modeling error:** the oracle in `check-invariants.ts` drifted from the intentional product rule (e.g. `MIN_SALES` changed on purpose). Update the oracle to match the new intentional rule, keep the property able to fail, and re-prove with `--expect-fail` on a scratch break.

## Prove the skill still bites

```bash
# 1) baseline must pass
npx tsx .cursor/skills/verify-credit-engine/scripts/check-invariants.ts

# 2) scratch-break eligibility (example): temporarily force eligible=true in computeShopCredit
# 3) must catch it
npx tsx .cursor/skills/verify-credit-engine/scripts/check-invariants.ts --expect-fail
# exit 0 with findings > 0

# 4) drop the scratch change; baseline passes again
```

Do not leave the scratch break in the tree.

## Bounds and assumptions

- Discrete grid only — not every floating-point volume. Unit sizes `{5,10,20}` and sale counts `{0,2,4,5,8,12}` stand in for continuous volume.
- Repayment clearance is asserted only when `estimatedSalesToClear < 40` (the hard bound inside `simulateAdvance`); over-cap or huge amounts may leave residual by design of that estimate.
- Does not verify UI wiring, FX invoice parsing, or Gateway streaming.
- Does not prove absence of races (functions are pure / single-threaded).

## Maintenance

After intentional credit-rule changes, run `/maintain-formal-verification-skill`. For state-machine narration of a future TLA+ model, use `/statechart` — do not copy its CLI into this skill.
