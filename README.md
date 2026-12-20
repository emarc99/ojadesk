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

## Monid Integration

Monid is the live market tool. A price question never goes to Gemini, and it never writes the shop ledger.

### When it runs

`/api/desk` treats a prompt as a market check when it contains `price`, `prices`, `market rate`, `selling for`, `going rate`, or `how much is`. The server then calls Monid. Sale, desk, and advance prompts stay on the credit path.

### Operations

1. **Detect the foods.** The query is scanned for stall foods such as rice, beans, chicken, salad, yam, and garri, in the order the trader said them. Up to 6 foods are priced in one check.
2. **Search once per food.** Each food gets its own Monid run: `POST https://api.monid.ai/v1/run` with provider `search1api`, endpoint `/search`, and a Lagos market query. `MONID_API_KEY` stays on the server.
3. **Read the public pages.** Each run returns titles, links, and snippets. If those snippets have no usable price, the same search is run again with page crawl so the desk can read the source page.
4. **Bind the figure to the food.** A naira amount is kept only when it sits beside that food. A rice price on the same page is not a beans price. Marketplace lines that start with “From ₦” are treated as floors and skipped. Seed listings and noodle flavours are ignored.
5. **Draw the screen.** `src/lib/market-screen.ts` writes OpenUI Lang: one price tile per food, a verify strip that names the source page, the Monid cost, and **Ledger unchanged**.
6. **Fail closed.** If Monid cannot run, the desk shows a blocked market screen. It does not invent a price.

### What Monid is not allowed to do

- It does not stage a sale.
- It does not change score, volume, or max advance.
- It does not speak the Monid cost chip. The voice reads the food prices only.

Results are cached on the server for one hour per search. The market screen is the Best Use of Monid path: Monid fetches the public pages, and code decides which figure belongs to which food.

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
