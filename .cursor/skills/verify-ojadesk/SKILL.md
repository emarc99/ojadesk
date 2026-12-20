---
name: verify-ojadesk
description: "Drive the ÒjàDesk web UI the way a trader does — credit desk, sale invoice, advance simulation, confirm, cheat blocks — and capture proof. Use when proving UI behavior after a change to the desk shell, golden screens, shop session, or credit-facing copy."
---

# Verify ÒjàDesk

Primary surface: the Next.js web UI at the desk (`src/components/oja-desk.tsx`). Secondary: pure credit math covered by `verify-credit-engine`. Demo Mode streams golden OpenUI Lang from `/api/desk` without `THESYS_API_KEY` — always verify with Demo Mode on unless the task is live Gateway.

Evidence root (survives cleanup): `artifacts/verify-ojadesk/`. Playwright profile (scratch): `.cursor/skills/verify-ojadesk/.profile/`.

Never drive a shared browser profile the user is using. Always set `OJADESK_URL` to the instance this run launched, and `OJADESK_PROFILE` to a disposable dir under the skill folder.

## Launch

From the repo root, on a free port so two runs can coexist:

```bash
# Windows PowerShell example — pick a free port
$env:PORT = "3010"
$env:OJADESK_FORCE_GOLDEN = "1"
npm run dev -- --port 3010 --hostname 127.0.0.1
```

Ready when `http://127.0.0.1:3010` returns HTML containing `ÒjàDesk` and the auto-loaded desk finishes streaming (chip `How's my shop?` is clickable). Demo Mode defaults on; localStorage key is `ojadesk.shop.v1`.

Teardown: stop only the `next` process you started (the shell job / PID you spawned). Do not `taskkill` by image name.

```bash
$env:OJADESK_URL = "http://127.0.0.1:3010"
node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs doctor
```

## Doctor

Read-only health. Fail closed if the URL is wrong or the brand is missing:

```bash
node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs doctor
```

Expect JSON with `ok: true`, the URL, and the storage key. If doctor fails, do not drive.

## Drive

Helper:

```bash
node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs <command> [args...]
```

Commands: `doctor`, `reset`, `select-trader <id>`, `click-chip "<label>"`, `click-button "<name>"`, `wait-text "<text>"`, `screenshot <path>`, `snapshot <path>`, `drive-desk`.

Stable handles (prefer these):

| Handle | Role |
|---|---|
| `ÒjàDesk` | Brand text |
| `Trader profile` | `<select aria-label>` — `strong` / `average` / `new` / `warned` |
| Demo mode | checkbox |
| Chips | `How's my shop?`, `Record a sale`, `Simulate advance`, `Confirm`, `Try to cheat` |
| Step nav | buttons `Shop`, `Sale`, `Advance`, `Send` |
| `Mark paid` | locks staged invoice into `extraSales` |
| `Request <n> USDC` | advance request from slider |
| `Prepare advance` | confirm packet |

Feature recipes live in `features/`. Read `features/README.md` before driving.

One-shot desk proof:

```bash
node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs drive-desk
```

## Evidence

For every mapped journey:

1. Capture the user action (chip/button name) and the resulting body text / ARIA / screenshot under `artifacts/verify-ojadesk/<feature>/`.
2. Proof must show the brand `ÒjàDesk` and the feature-specific signal (score/Need list, invoice lines, slider+fee, lender note, or Blocked cheat rows).
3. Side effects: after `Mark paid`, `localStorage` `ojadesk.shop.v1` gains an `extraSales` entry — confirm via a second desk view (sales count / toast), not only the click.
4. Exercise the real chip → `/api/desk` → Renderer path. Do not stub golden Lang in the browser.

## Cleanup

1. Stop the Next process this run started.
2. Delete `.cursor/skills/verify-ojadesk/.profile/` if you created it.
3. Keep `artifacts/verify-ojadesk/**` — never delete proof.

## Helpers

```bash
node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs doctor
node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs drive-desk
```

Requires `playwright` from the repo `devDependencies` (already installed). First-time browser binaries: `npx playwright install chromium`.
