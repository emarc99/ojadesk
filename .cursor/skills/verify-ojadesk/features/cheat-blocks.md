# Cheat blocks

Try to cheat lists blocked attempts (self-payment, over-ladder borrow, reused customers). The shop record does not change.

## Sub-features

- `cheat-open` shows the three blocked attempts.
- `cheat-closed` confirms the record is unchanged after viewing.

## How to get to it (user POV)

- Choose the chip `Try to cheat`.

## Driving it with verify-ojadesk

Preconditions:

- Doctor ok; reset; Demo on; any trader.

- **Open cheats.** Run `… click-chip "Try to cheat"`. Body lists Blocked results (SelfPayment / AdvanceTooLarge / NeedUniquePayers).
- **No mutation.** Return to desk (`How's my shop?`). Sales count and eligibility match the pre-cheat baseline.
- **Proof.** Screenshot under `artifacts/verify-ojadesk/cheat/` showing Blocked rows; desk snapshot after for unchanged record.

## Gotchas

- Guide copy says attempts are blocked and the record does not change — assert both UI and session side effect.
- Do not click into live Gateway for this path; golden cheat screen is the contract.
