# ÒjàDesk

**A merchant credit desk that answers with screens, not chat.**

ÒjàDesk is built for a Lagos market stall. The trader speaks or types a sale, a Lagos market price, or an advance. OpenUI draws the screen for that moment. Gemini writes the live desk. Monid reads public market pages. Code owns every naira, score, fee, and cap.

**Live desk:** [https://burnthechat.vercel.app](https://burnthechat.vercel.app)  
**Source:** [https://github.com/emarc99/ojadesk](https://github.com/emarc99/ojadesk)  
**Demo:** [https://youtu.be/QX8PB4WDGYs](https://youtu.be/QX8PB4WDGYs) — 2:20 live walkthrough of the current desk

Built for [Burn the Chat](https://www.burnthechat.com/), Application track, and Best Use of Monid.

## What the desk does

| Moment | What the trader does | What the screen shows |
|---|---|---|
| Shop | Opens the desk | Score, sales, customers, volume, max advance, eligibility |
| Market | Asks a Lagos price | Monid results, one price per food, ledger unchanged |
| Sale | Says two bags of rice | Invoice, code checks, **Mark paid** |
| Advance | Drags the amount | Fee, risk, sales to clear, then confirm |
| Voice | Taps **Speak** | Full sentence in, female voice back |
| Trust | Tries to cheat | Blocked rows, record unchanged |

Live mode is the default. Demo Mode in Settings is only for a deterministic golden take.

## Architecture

The browser never sees an API key. Money figures never come from the model.

```mermaid
flowchart LR
  trader[Trader: Speak or type]
  desk[OjaDesk renderer]
  api["/api/desk"]
  speak["/api/speak"]
  engine[credit-engine]
  gemini[Gemini]
  monid[Monid search]
  trader --> desk
  desk --> api
  desk --> speak
  api --> engine
  api -->|sale, desk, advance| gemini
  api -->|price check| monid
  speak --> gemini
  engine --> desk
  gemini -->|OpenUI Lang| desk
  monid -->|priced screen| desk
```

### Request path

1. `src/components/oja-desk.tsx` holds the shop session in `localStorage` under `ojadesk.shop.v1` and posts the prompt to `/api/desk`.
2. `/api/desk` rejects unknown Origins in production, then routes the prompt:
   - Market prompt → `src/lib/monid.ts` → Monid `search1api` → `src/lib/market-screen.ts`
   - Demo Mode or missing Gemini key → `src/lib/golden-screens.ts`
   - Otherwise Gemini `gemini-3.5-flash-lite` writes OpenUI Lang from shop facts
3. `@openuidev/react-lang` renders that Lang with the ÒjàDesk library in `src/lib/openui-library.tsx`.
4. `/api/speak` sends only the screen transcript to Gemini TTS (`gemini-3.8-flash-tts`, voice Aoede).

### What code owns

`src/lib/credit-engine.ts` is the only place that computes:

- eligibility: at least 5 sales and 3 unique customers, no linked-wallet flag, no open advance
- max advance: ladder cap and 30% of volume
- fee: 5%
- repayment: later sales clear the advance

The sale invoice, slider, and lender note all re-read those functions. A market check can show a public price. It cannot stage a sale or move the ledger.

### Market check

Monid is used as a tool, not as a chatbot. For each asked food the server searches Lagos market pages, keeps a naira figure only when it sits beside that food, skips marketplace “from” floors, and draws one OpenUI screen. If the snippets have no price, it crawls the page and reads again.

### Voice

The mic stays open through a short pause, then sends the sentence. Playback reads the title, the food prices, and the lede. It does not read the Monid cost chip.

## Run locally

```bash
npm install
```

Copy `.env.example` to `.env.local`:

```bash
GEMINI_API_KEY=
MONID_API_KEY=
```

Keys stay on the server. `THESYS_API_KEY` is optional.

```bash
npm run generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm test
npm run typecheck
npm run build
```

## Demo video

Watch the live cut: [https://youtu.be/QX8PB4WDGYs](https://youtu.be/QX8PB4WDGYs)

`OjaDesk.mp4` is 2 minutes 20 seconds, 1920×1080, recorded on the live desk with Demo Mode off.

| Time | On screen |
|---|---|
| 0:00 | Mama Bisi desk: score 73, 12 sales, 5 customers, 25 USDC |
| 0:15 | Spoken ask: price of beans, rice, chicken and salad |
| 0:20 | Monid market check. One public Lagos price per food. Ledger unchanged |
| 1:00 | Sale locked. Desk moves to 13 sales, 6 customers, score 78 |
| 1:30 | Advance slider: amount, 5% fee, total due, sales to clear |
| 1:45 | Confirm 25 USDC with the lender note and disbursement audit |
| 2:00 | Advance marked active on the desk |

### Monid in the demo

At 0:15 the trader asks for four Lagos prices. ÒjàDesk does not invent those figures.

1. The desk sends the market prompt to the server.
2. The server calls Monid `search1api` once per food: beans, rice, chicken, salad.
3. A naira figure is kept only when it is written next to that food on a public page.
4. OpenUI draws the market screen: beans ₦1,705, rice ₦38,000, chicken ₦3,500, salad ₦7,500.
5. The verify strip names the source page beside each price.
6. The shop ledger stays unchanged. A public price is not a sale until the trader records one.

That beat is the Best Use of Monid entry: Monid is the live market tool behind the screen, and the credit math stays in code.

## Submission

- Track: Application
- Bonus: Best Use of Monid
- One line: Generative merchant desk where every sale builds credit and every number is checked by code.
- Post on X or LinkedIn and tag `@openuidev`

```
ÒjàDesk — a merchant credit desk that answers with screens, not chat.

Speak a sale, a Lagos market price, or an advance. OpenUI draws the desk. Monid reads public prices. Code checks every naira.

https://burnthechat.vercel.app
https://github.com/emarc99/ojadesk

@openuidev #BurnTheChat
```

## Licence

MIT
