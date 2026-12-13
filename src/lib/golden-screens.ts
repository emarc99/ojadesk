import {
  CHEAT_ATTEMPTS,
  computeShopCredit,
  lenderNote,
  simulateAdvance,
  buildInvoice,
  type ShopInput,
} from "./credit-engine";
import { getTrader } from "./mock-traders";
import type { ShopSession } from "./shop-state";
import { resolveShop } from "./shop-state";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function detectScreen(prompt: string): "sale" | "desk" | "sim" | "confirm" | "cheat" {
  const p = prompt.toLowerCase();
  if (p.includes("cheat") || p.includes("fake")) return "cheat";
  if (p.includes("confirm") || p.includes("request advance") || p.includes("lender"))
    return "confirm";
  if (p.includes("simulate") || p.includes("advance") || p.includes("slider")) return "sim";
  if (
    p.includes("sale") ||
    p.includes("sold") ||
    p.includes("invoice") ||
    p.includes("bags") ||
    p.includes("rice") ||
    p.includes("₦") ||
    /\d+\s+\w+/.test(p)
  ) {
    if (p.includes("credit") || p.includes("desk") || p.includes("score")) return "desk";
    if (!p.includes("how") && !p.includes("show my")) return "sale";
  }
  return "desk";
}

export function goldenProgram(prompt: string, session: ShopSession): string {
  const shop = resolveShop(session);
  const screen = detectScreen(prompt);
  switch (screen) {
    case "sale":
      return goldenSale(prompt, shop);
    case "sim":
      return goldenSim(shop, session.lastAdvanceAmount);
    case "confirm":
      return goldenConfirm(shop, session.lastAdvanceAmount);
    case "cheat":
      return goldenCheat();
    default:
      return goldenDesk(shop);
  }
}

function goldenDesk(shop: ShopInput): string {
  const c = computeShopCredit(shop);
  const days = c.spark.map((s) => `"${s.day.slice(5)}"`).join(", ");
  const vols = c.spark.map((s) => s.volume).join(", ");
  const needs = c.needs
    .map((n, i) => `n${i + 1} = CheckItem(${n.done}, "${esc(n.detail)}")`)
    .join("\n");
  const needRefs = c.needs.map((_, i) => `n${i + 1}`).join(", ");
  const warn = c.warning
    ? `warn = Callout("warn", "${esc(c.warning)}")\n`
    : `warn = Callout("ok", "Record looks clean for lenders.")\n`;

  return `root = DeskShell([title, score, kpis, spark, needs, warn, actions])
title = SectionTitle("Credit desk", "${esc(c.name)}", "Every sale builds your credit.")
score = ScoreHero(${c.score}, "${c.eligible ? "Eligible for an advance" : "Not eligible yet"}")
k1 = Kpi("Sales", "${c.stats.sales}")
k2 = Kpi("Customers", "${c.stats.customers}")
k3 = Kpi("Volume", "${c.stats.volume} USDC")
k4 = Kpi("Max advance", "${c.maxAdvance} USDC")
kpis = KpiRow([k1, k2, k3, k4])
spark = SalesSpark("Recent volume", [${days}], [${vols}])
${needs}
needs = NeedList("What you still need", [${needRefs}])
${warn}b1 = DeskButton("Simulate ${Math.min(25, c.maxAdvance || 10)} USDC advance", "primary", @ToAssistant("Simulate a ${Math.min(25, c.maxAdvance || 10)} USDC advance"))
b2 = DeskButton("Record a sale", "secondary", @ToAssistant("Record a sale: 2 bags of rice 48000 each"))
b3 = DeskButton("Try to cheat", "ghost", @ToAssistant("Show try to cheat"))
actions = ActionBar([b1, b2, b3])`;
}

function goldenSale(prompt: string, shop: ShopInput): string {
  const raw = prompt.replace(/^record a sale:?\s*/i, "").trim() || "2 bags of rice 48000 each";
  const inv = buildInvoice(raw);
  const lines = inv.lines
    .map(
      (l, i) =>
        `l${i + 1} = InvoiceLine("${esc(`${l.qty} × ${l.item}`)}", "₦${l.lineNgn.toLocaleString()}")`,
    )
    .join("\n");
  const lineRefs = inv.lines.map((_, i) => `l${i + 1}`).join(", ");
  const checks = inv.checks
    .map((c, i) => `c${i + 1} = CheckItem(${c.ok}, "${esc(c.label)}")`)
    .join("\n");
  const checkRefs = inv.checks.map((_, i) => `c${i + 1}`).join(", ");

  return `root = DeskShell([title, invoice, actions])
title = SectionTitle("New sale", "${esc(shop.name)}", "AI writes the invoice. Code re-checks every naira.")
${lines}
${checks}
checks = VerifyStrip("Checked by code", [${checkRefs}])
invoice = InvoicePanel("Spoken sale", "₦${inv.totalNgn.toLocaleString()} · $${inv.totalUsdc} USDC", [${lineRefs}], checks)
b1 = DeskButton("Mark paid", "primary", @MarkPaid())
b2 = DeskButton("Show credit desk", "secondary", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1, b2])`;
}

function goldenSim(shop: ShopInput, amount: number): string {
  const c = computeShopCredit(shop);
  const max = c.maxAdvance;
  const amt = max <= 0 ? 0 : Math.min(amount > 0 ? amount : Math.min(25, max), max);
  return `root = DeskShell([title, controls, actions])
title = SectionTitle("Advance", "Simulate working capital", "Slider updates from code — zero extra model calls.")
controls = AdvanceControls(${max}, ${amt}, 12)
b1 = DeskButton("Back to desk", "ghost", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1])`;
}

function goldenConfirm(shop: ShopInput, amount: number): string {
  const c = computeShopCredit(shop);
  const max = c.maxAdvance;
  const amt = max <= 0 ? 0 : Math.min(amount > 0 ? amount : Math.min(25, max), max);
  const sim = simulateAdvance(amt, max);
  const note = lenderNote(c, sim);
  const eligible = c.eligible && sim.withinCap && amt > 0;
  const checks = [
    `c1 = CheckItem(${note.verification.verified}, "${esc(note.verification.footer)}")`,
    `c2 = CheckItem(${sim.withinCap && max > 0}, "${max > 0 && sim.withinCap ? `Within cap ${max} USDC` : "Blocked — no eligible advance"}")`,
    `c3 = CheckItem(${eligible}, "Fee ${sim.fee} USDC · total due ${sim.totalDue} USDC")`,
  ].join("\n");

  if (!eligible) {
    return `root = DeskShell([title, note, actions])
title = SectionTitle("Confirm", "Advance blocked", "Finish the Need list before requesting capital.")
${checks}
checks = VerifyStrip("Digit audit", [c1, c2, c3])
note = LenderNote("${esc(note.text)}", checks)
b1 = DeskButton("Back to desk", "primary", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1])`;
  }

  return `root = DeskShell([title, note, actions])
title = SectionTitle("Confirm", "Request ${amt} USDC advance", "Nothing to remember — repayments carve from later sales.")
${checks}
checks = VerifyStrip("Digit audit", [c1, c2, c3])
note = LenderNote("${esc(note.text)}", checks)
b1 = DeskButton("Prepare advance", "primary", @PrepareAdvance(${amt}))
b2 = DeskButton("Try to cheat", "secondary", @ToAssistant("Show try to cheat"))
b3 = DeskButton("Back", "ghost", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1, b2, b3])`;
}

function goldenCheat(): string {
  const items = CHEAT_ATTEMPTS.map(
    (c, i) =>
      `x${i + 1} = CheatItem("${esc(c.label)}", "${esc(c.result)}", "${esc(c.detail)}")`,
  ).join("\n");
  return `root = DeskShell([title, panel, actions])
title = SectionTitle("Trust", "Try to cheat", "Watch the rules fail closed.")
${items}
panel = CheatPanel("Your record is only worth something if it can’t be faked.", [x1, x2, x3])
b1 = DeskButton("Back to desk", "primary", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1])`;
}

/** Extract amount like 25 from prompts. */
export function parseAmount(prompt: string, fallback = 25): number {
  const m = prompt.match(/(\d+(?:\.\d+)?)\s*usdc/i) || prompt.match(/for\s+(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : fallback;
}
