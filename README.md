# ÒjàDesk

**Generative credit console — ask once, get the screen.**

Coral Atelier UI for [Burn the Chat](https://www.burnthechat.com/) (Application track). Plain-language prompts become interactive OpenUI screens (sale, credit, advance, confirm) — not a text wall. Live mode defaults to **Claude Sonnet 5.5** (Astra / Opus / Neon also available).

Built by the creator of **Òjà** (MLH Solana Hackathon: 1st overall · DeFi · AI · Best Beginner). Same idea, OpenUI-native: sales → credit → self-repaying advance, with **AI proposes, code verifies**.

## What it does

1. **Sale** — “2 bags of rice 48000 each” → invoice + ✓ checks from code  
2. **Desk** — giant credit score, KPIs, sparkline, eligibility Need list  
3. **Simulator** — slider updates fee / risk / repayment **with zero extra model calls**  
4. **Confirm** — lender note with digit audit → Prepare advance  
5. **Try to cheat** — canned Blocked results (trust theater)

Demo Mode (on by default) streams deterministic golden OpenUI Lang so demos never flop. Turn it off and set `THESYS_API_KEY` to use OpenUI Gateway live.

**Live:** [https://burnthechat.vercel.app](https://burnthechat.vercel.app)  
**Repo:** [https://github.com/emarc99/ojadesk](https://github.com/emarc99/ojadesk)  
**Demo video:** [release v0.1.0](https://github.com/emarc99/ojadesk/releases/tag/v0.1.0) (upload to YouTube/Loom for the form)

## Stack

- Next.js 16 + TypeScript  
- OpenUI (`@openuidev/react-lang`, Gateway)  
- Pure credit engine ported from Òjà (no wallet required for the happy path)

## Run

```bash
npm install
npx @openuidev/cli@latest generate-api-key   # optional for live model; Demo Mode works without it
npm run generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm test          # credit-engine unit tests
npm run typecheck
npm run build
```

## Demo script (~60 seconds)

1. Open the live desk (Demo Mode on, trader `strong`).  
2. Chip **How’s my shop?** — score + Need list streams in.  
3. Chip **Record a sale** — invoice + VerifyStrip → **Mark paid**.  
4. Chip **Simulate advance** — drag the slider; meters update instantly.  
5. **Request** → Confirm with ✓ digit audit → **Prepare advance** toast.  
6. **Try to cheat** → Blocked · SelfPayment / AdvanceTooLarge / NeedUniquePayers.

Overlay copy: *“The AI can write the lender note. It can’t invent the digits.”*

## Submission (Burn the Chat)

- **Track:** Application  
- **One-liner:** Generative merchant desk where every sale builds credit and every number is checked by code.  
- Demo video (~1 min) + repo link + public post tagging **@openuidev**  
- Live deploy optional but recommended for votes  

## X hooks

- The AI can write the lender note. It can’t invent the digits.  
- Tap cheat. Watch it fail. That’s the product.  
- Score out of 100. Checklist before credit. No vibes lending.

## Licence

MIT
