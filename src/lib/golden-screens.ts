import {
  CHEAT_ATTEMPTS,
  computeShopCredit,
  lenderNote,
  simulateAdvance,
  buildInvoice,
  type ShopInput,
} from "./credit-engine";
import type { ShopSession } from "./shop-state";
import { resolveShop } from "./shop-state";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function detectScreen(prompt: string): "sale" | "desk" | "sim" | "confirm" | "cheat" | "market" {
  const p = prompt.toLowerCase();
  if (/\b(price|prices|market rate|selling for|going rate|how much is)\b/.test(p)) return "market";
  if (p.includes("cheat") || p.includes("fake")) return "cheat";
  if (p.includes("confirm") || p.includes("request advance") || p.includes("lender"))
    return "confirm";
  if (p.includes("simulate") || p.includes("advance") || p.includes("slider")) return "sim";
  if (
    p.includes("sale") ||
    p.includes("sold") ||
    p.includes("invoice") ||
    p.includes("bags") ||
    /\brice\b/.test(p) ||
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
    ? `warn = Callout("warn", "${esc(c.warning)}")`
    : `warn = Callout("ok", "Record looks clean for lenders.")`;
  const lede = c.eligible
    ? `${c.stats.sales} sales from ${c.stats.customers} customers. You can draw up to ${c.maxAdvance} USDC.`
    : `${c.stats.sales} sales from ${c.stats.customers} customers. Finish eligibility before an advance.`;
  const simAmt = Math.min(25, c.maxAdvance || 10);

  const primary = c.eligible
    ? `b1 = DeskButton("Simulate ${simAmt} USDC", "primary", @ToAssistant("Simulate a ${simAmt} USDC advance"))
b2 = DeskButton("Record a sale", "ghost", @ToAssistant("Record a sale: 2 bags of rice 48000 each"))
actions = ActionBar([b1, b2])`
    : `b1 = DeskButton("Record a sale", "primary", @ToAssistant("Record a sale: 2 bags of rice 48000 each"))
actions = ActionBar([b1])`;

  return `root = DeskShell([frame, actions, band, grid])
frame = ScreenFrame("Your shop", "${esc(c.name)}", "${esc(lede)}", [ch1])
ch1 = StatusChip("${c.eligible ? "Eligible" : "Not eligible"}", "${c.eligible ? "olive" : "warn"}")
${primary}
k1 = Kpi("Sales", "${c.stats.sales}", "on record")
k2 = Kpi("Customers", "${c.stats.customers}", "payers")
k3 = Kpi("Volume", "${c.stats.volume}", "USDC")
k4 = Kpi("You can draw", "${c.maxAdvance}", "USDC")
band = StatBand([k1, k2, k3, k4])
score = ScoreHero(${c.score}, "${c.eligible ? "Ready to draw" : "Keep selling"}")
volHead = SectionHead("Recent sales")
spark = SalesSpark("Volume", [${days}], [${vols}])
${needs}
needHead = SectionHead("Before an advance")
needs = NeedList("", [${needRefs}])
${warn}
main = DeskCol("main", [score, volHead, spark])
side = DeskCol("side", [needHead, needs, warn])
grid = DeskGrid([main, side])`;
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
  const naira = inv.totalNgn.toLocaleString();

  return `root = DeskShell([frame, invoice, actions])
frame = ScreenFrame("New sale", "${esc(shop.name)}", "Spoken just now. Code re-added every line.", [ch1, ch2])
ch1 = StatusChip("₦${naira}", "coral")
ch2 = StatusChip("$${inv.totalUsdc} USDC", "olive")
${lines}
${checks}
checks = VerifyStrip("Checked by code", [${checkRefs}])
invoice = InvoicePanel("Spoken sale", "₦${naira} · $${inv.totalUsdc} USDC", [${lineRefs}], checks)
b1 = DeskButton("Mark paid", "primary", @MarkPaid())
b2 = DeskButton("Back to shop", "ghost", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1, b2])`;
}

function goldenSim(shop: ShopInput, amount: number): string {
  const c = computeShopCredit(shop);
  const max = c.maxAdvance;
  const amt = max <= 0 ? 0 : Math.min(amount > 0 ? amount : Math.min(25, max), max);
  const capTone = max > 0 ? "olive" : "warn";
  const capLabel = max > 0 ? `Cap ${max} USDC` : "No cap yet";

  return `root = DeskShell([frame, grid])
frame = ScreenFrame("Advance", "Choose an amount", "Fee is 5 percent. Nothing is sent until you request it.", [ch1])
ch1 = StatusChip("${capLabel}", "${capTone}")
controls = AdvanceControls(${max}, ${amt}, 12)
c1 = CheckItem(true, "Fee is 5 percent, owned by code")
c2 = CheckItem(true, "Later sales repay 20 percent each")
c3 = CheckItem(${max > 0}, "${max > 0 ? `Your cap is ${max} USDC` : "No eligible cap yet"}")
checks = VerifyStrip("Checked by code", [c1, c2, c3])
main = DeskCol("main", [controls])
side = DeskCol("side", [checks])
grid = DeskGrid([main, side])`;
}

function goldenConfirm(shop: ShopInput, amount: number): string {
  const c = computeShopCredit(shop);
  const max = c.maxAdvance;
  const amt = max <= 0 ? 0 : Math.min(amount > 0 ? amount : Math.min(25, max), max);
  const sim = simulateAdvance(amt, max);
  const note = lenderNote(c, sim);
  const eligible = c.eligible && sim.withinCap && amt > 0;
  const riskTone = sim.risk === "high" ? "warn" : sim.risk === "medium" ? "coral" : "olive";
  const auditLine = note.verification.footer.replace(/^\u2713\s*/, "");
  const checks = [
    `c1 = CheckItem(${note.verification.verified}, "${esc(auditLine)}")`,
    `c2 = CheckItem(${sim.withinCap && max > 0}, "${max > 0 && sim.withinCap ? `Within cap ${max} USDC` : "Blocked — no eligible advance"}")`,
    `c3 = CheckItem(${eligible}, "Fee ${sim.fee} USDC · total due ${sim.totalDue} USDC")`,
  ].join("\n");

  const band = `k1 = Kpi("Amount", "${sim.amount}", "USDC")
k2 = Kpi("Fee", "${sim.fee}", "USDC")
k3 = Kpi("To repay", "${sim.totalDue}", "USDC")
k4 = Kpi("Clears in", "~${sim.estimatedSalesToClear}", "sales")
band = StatBand([k1, k2, k3, k4])`;

  if (!eligible) {
    return `root = DeskShell([frame, actions, band, note])
frame = ScreenFrame("Confirm", "Not ready yet", "Finish the shop checklist before sending an advance.", [ch1])
ch1 = StatusChip("Blocked", "warn")
${checks}
checks = VerifyStrip("Digit audit", [c1, c2, c3])
note = LenderNote("${esc(note.text)}", checks)
${band}
b1 = DeskButton("Back to shop", "primary", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1])`;
  }

  return `root = DeskShell([frame, actions, band, note])
frame = ScreenFrame("Confirm", "Send ${amt} USDC", "Later sales pay this down.", [ch1])
ch1 = StatusChip("${sim.risk} risk", "${riskTone}")
${checks}
checks = VerifyStrip("Digit audit", [c1, c2, c3])
note = LenderNote("${esc(note.text)}", checks)
${band}
b1 = DeskButton("Prepare advance", "primary", @PrepareAdvance(${amt}))
b2 = DeskButton("Back", "ghost", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1, b2])`;
}

function goldenCheat(): string {
  const items = CHEAT_ATTEMPTS.map(
    (c, i) =>
      `x${i + 1} = CheatItem("${esc(c.label)}", "${esc(c.result)}", "${esc(c.detail)}")`,
  ).join("\n");
  return `root = DeskShell([frame, actions, panel])
frame = ScreenFrame("Trust", "Try to cheat", "Three ways to fake a record. All three fail closed.", [ch1])
ch1 = StatusChip("Fail closed", "warn")
${items}
panel = CheatPanel("Your record is only worth something if it cannot be faked.", [x1, x2, x3])
b1 = DeskButton("Back to desk", "primary", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1])`;
}

/** Extract amount like 25 from prompts. */
export function parseAmount(prompt: string, fallback = 25): number {
  const m = prompt.match(/(\d+(?:\.\d+)?)\s*usdc/i) || prompt.match(/for\s+(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : fallback;
}
