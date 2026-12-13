/** Pure credit math ported from Òjà. No chain / RPC. */

export const CREDIT_LADDER = [10, 25, 50, 100] as const;
export const MAX_ADVANCE_SHARE = 0.3;
export const MIN_SALES = 5;
export const MIN_PAYERS = 3;
export const FEE_BPS = 500;
export const REPAY_BPS = 2000;

export type SaleReceipt = {
  id: string;
  item: string;
  amountUsdc: number;
  payer: string;
  ts: number;
};

export type ShopInput = {
  id: string;
  name: string;
  sales: SaleReceipt[];
  completedAdvances: number;
  linkedPayers?: string[];
  hasOpenAdvance?: boolean;
};

export type NeedItem = {
  id: string;
  label: string;
  done: boolean;
  detail: string;
};

export type ShopCredit = {
  id: string;
  name: string;
  score: number;
  eligible: boolean;
  maxAdvance: number;
  ladderCap: number;
  volumeCap: number;
  stats: {
    sales: number;
    volume: number;
    customers: number;
    activeDays: number;
    completedAdvances: number;
  };
  needs: NeedItem[];
  linkedPayers: string[];
  warning: string | null;
  spark: { day: string; volume: number }[];
  recentSales: SaleReceipt[];
};

export type RepayStep = {
  saleIndex: number;
  payment: number;
  remaining: number;
};

export type AdvanceSimulation = {
  amount: number;
  fee: number;
  totalDue: number;
  repayBps: number;
  repayPercent: number;
  estimatedSalesToClear: number;
  risk: "low" | "medium" | "high";
  riskLabel: string;
  steps: RepayStep[];
  withinCap: boolean;
  maxAdvance: number;
};

export type VerifyCheck = {
  ok: boolean;
  label: string;
};

export type ClaimVerification = {
  claims: number;
  unverified: string[];
  verified: boolean;
  footer: string;
};

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeShopCredit(shop: ShopInput): ShopCredit {
  const sales = shop.sales.length;
  const volume = round2(shop.sales.reduce((sum, s) => sum + s.amountUsdc, 0));
  const payers = [...new Set(shop.sales.map((s) => s.payer))];
  const activeDays = new Set(
    shop.sales.map((s) => new Date(s.ts).toISOString().slice(0, 10)),
  ).size;
  const linkedPayers = shop.linkedPayers ?? [];
  const completedAdvances = shop.completedAdvances;

  const ladderCap =
    CREDIT_LADDER[Math.min(completedAdvances, CREDIT_LADDER.length - 1)] ??
    CREDIT_LADDER[CREDIT_LADDER.length - 1];
  const volumeCap = round2(volume * MAX_ADVANCE_SHARE);
  const eligible =
    sales >= MIN_SALES &&
    payers.length >= MIN_PAYERS &&
    !shop.hasOpenAdvance &&
    linkedPayers.length === 0;
  const maxAdvance = eligible ? Math.min(ladderCap, volumeCap) : 0;

  const score = Math.max(
    0,
    Math.round(
      Math.min(sales / 20, 1) * 25 +
        Math.min(payers.length / 8, 1) * 25 +
        Math.min(activeDays / 7, 1) * 20 +
        Math.min(volume / 100, 1) * 15 +
        Math.min(completedAdvances / 2, 1) * 15 -
        linkedPayers.length * 20,
    ),
  );

  const needs: NeedItem[] = [
    {
      id: "sales",
      label: "Sales on record",
      done: sales >= MIN_SALES,
      detail: `${Math.min(sales, MIN_SALES)} of ${MIN_SALES} sales`,
    },
    {
      id: "payers",
      label: "Unique customers",
      done: payers.length >= MIN_PAYERS,
      detail: `${Math.min(payers.length, MIN_PAYERS)} of ${MIN_PAYERS} customers`,
    },
    {
      id: "linked",
      label: "No linked-wallet risk",
      done: linkedPayers.length === 0,
      detail:
        linkedPayers.length === 0
          ? "Clean customer set"
          : `${linkedPayers.length} linked wallet(s) flagged`,
    },
    {
      id: "open",
      label: "No open advance",
      done: !shop.hasOpenAdvance,
      detail: shop.hasOpenAdvance ? "Repay the open advance first" : "Ready to request",
    },
  ];

  const warning =
    linkedPayers.length > 0
      ? "Advances paused: a customer wallet looks linked to the shop owner."
      : null;

  return {
    id: shop.id,
    name: shop.name,
    score,
    eligible,
    maxAdvance,
    ladderCap,
    volumeCap,
    stats: {
      sales,
      volume,
      customers: payers.length,
      activeDays,
      completedAdvances,
    },
    needs,
    linkedPayers,
    warning,
    spark: buildSpark(shop.sales),
    recentSales: [...shop.sales].sort((a, b) => b.ts - a.ts).slice(0, 8),
  };
}

function buildSpark(sales: SaleReceipt[]): { day: string; volume: number }[] {
  const byDay = new Map<string, number>();
  for (const sale of sales) {
    const day = new Date(sale.ts).toISOString().slice(0, 10);
    byDay.set(day, round2((byDay.get(day) ?? 0) + sale.amountUsdc));
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([day, volume]) => ({ day, volume }));
}

export function simulateAdvance(
  amount: number,
  maxAdvance: number,
  avgSaleUsdc = 12,
): AdvanceSimulation {
  const clamped = round2(Math.max(0, amount));
  const fee = round2((clamped * FEE_BPS) / 10_000);
  const totalDue = round2(clamped + fee);
  const withinCap = clamped > 0 && clamped <= maxAdvance + 1e-9;

  const steps: RepayStep[] = [];
  let remaining = totalDue;
  let saleIndex = 0;
  const perSale = Math.max(avgSaleUsdc * (REPAY_BPS / 10_000), 0.5);

  while (remaining > 0.009 && saleIndex < 40) {
    saleIndex += 1;
    const payment = round2(Math.min(perSale, remaining));
    remaining = round2(remaining - payment);
    steps.push({ saleIndex, payment, remaining });
  }

  const load = maxAdvance > 0 ? clamped / maxAdvance : 1;
  const risk: AdvanceSimulation["risk"] =
    !withinCap || load > 0.95 ? "high" : load > 0.65 ? "medium" : "low";
  const riskLabel =
    risk === "high"
      ? "Over signal — reduce amount or grow volume"
      : risk === "medium"
        ? "At the edge of your ladder step"
        : "Healthy clearance from future sales";

  return {
    amount: clamped,
    fee,
    totalDue,
    repayBps: REPAY_BPS,
    repayPercent: REPAY_BPS / 100,
    estimatedSalesToClear: saleIndex,
    risk,
    riskLabel,
    steps,
    withinCap,
    maxAdvance,
  };
}

export function buildInvoice(raw: string): {
  lines: { item: string; qty: number; unitNgn: number; lineNgn: number }[];
  totalNgn: number;
  totalUsdc: number;
  rate: number;
  checks: VerifyCheck[];
  aiSaidTotal: number | null;
} {
  const rate = 1550; // demo FX; code owns the number
  const lines: { item: string; qty: number; unitNgn: number; lineNgn: number }[] = [];
  const text = raw.trim();

  // Patterns: "2 bags of rice 48000 each" or "jollof 1500 x 3"
  const eachMatch = [
    ...text.matchAll(
      /(\d+)\s+([a-zA-Z][\w\s]{0,40}?)\s+(\d[\d,]*)\s*(?:each|ea)?/gi,
    ),
  ];
  const xMatch = [...text.matchAll(/([a-zA-Z][\w\s]{0,30}?)\s+(\d[\d,]*)\s*[x×]\s*(\d+)/gi)];

  if (eachMatch.length) {
    for (const m of eachMatch) {
      const qty = Number(m[1]);
      const item = m[2].trim();
      const unitNgn = Number(m[3].replace(/,/g, ""));
      if (!qty || !unitNgn) continue;
      lines.push({ item, qty, unitNgn, lineNgn: qty * unitNgn });
    }
  } else if (xMatch.length) {
    for (const m of xMatch) {
      const item = m[1].trim();
      const unitNgn = Number(m[2].replace(/,/g, ""));
      const qty = Number(m[3]);
      if (!qty || !unitNgn) continue;
      lines.push({ item, qty, unitNgn, lineNgn: qty * unitNgn });
    }
  } else {
    const loose = text.match(/(\d[\d,]*)/);
    const amount = loose ? Number(loose[1].replace(/,/g, "")) : 5000;
    lines.push({ item: text.slice(0, 48) || "Sale", qty: 1, unitNgn: amount, lineNgn: amount });
  }

  const totalNgn = lines.reduce((s, l) => s + l.lineNgn, 0);
  const totalUsdc = round2(totalNgn / rate);
  const aiSaidTotal = totalNgn; // demo: AI and code agree after recompute
  const checks: VerifyCheck[] = [
    {
      ok: true,
      label: `Total re-added by code: ₦${totalNgn.toLocaleString()}`,
    },
    {
      ok: true,
      label: `FX owned by code: ₦${rate.toLocaleString()} / USDC → $${totalUsdc}`,
    },
    {
      ok: lines.length > 0,
      label: lines.length > 0 ? `${lines.length} line(s) parsed` : "Could not parse sale lines",
    },
  ];

  return { lines, totalNgn, totalUsdc, rate, checks, aiSaidTotal };
}

export function verifyClaims(
  text: string,
  facts: number[],
  tolerance = 0.005,
): ClaimVerification {
  const allowed = [...facts, 100];
  const claims = text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? [];
  const unverified = claims.filter((claim) => {
    const n = Number(claim.replace(/,/g, ""));
    return !allowed.some((v) => Math.abs(v - n) < tolerance);
  });
  const verified = claims.length > 0 && unverified.length === 0;
  return {
    claims: claims.length,
    unverified,
    verified,
    footer: verified
      ? `✓ All ${claims.length} numbers match the record`
      : unverified.length
        ? `! Not in the record: ${unverified.join(", ")}`
        : "! No numbers to verify",
  };
}

export function lenderNote(credit: ShopCredit, sim: AdvanceSimulation): {
  text: string;
  verification: ClaimVerification;
} {
  const text = [
    `${credit.name} has ${credit.stats.sales} sales from ${credit.stats.customers} customers, totaling ${credit.stats.volume} USDC.`,
    `Credit score ${credit.score}/100. Max advance ${credit.maxAdvance} USDC on the current ladder step.`,
    `Requested ${sim.amount} USDC: fee ${sim.fee} USDC, total due ${sim.totalDue} USDC, about ${sim.estimatedSalesToClear} sales to clear at ${sim.repayPercent}% per sale.`,
  ].join(" ");

  const facts = [
    credit.stats.sales,
    credit.stats.customers,
    credit.stats.volume,
    credit.score,
    credit.maxAdvance,
    sim.amount,
    sim.fee,
    sim.totalDue,
    sim.estimatedSalesToClear,
    sim.repayPercent,
  ];

  return { text, verification: verifyClaims(text, facts) };
}

export const CHEAT_ATTEMPTS = [
  {
    id: "self_payment",
    label: "Pay my own shop",
    result: "Blocked · SelfPayment",
    detail: "A shop cannot fund its own sales history.",
  },
  {
    id: "too_large",
    label: "Borrow above the ladder",
    result: "Blocked · AdvanceTooLarge",
    detail: "First advances cap at the credit ladder, not vibes.",
  },
  {
    id: "fake_customers",
    label: "Reuse one customer wallet",
    result: "Blocked · NeedUniquePayers",
    detail: "Unique customers are required before an advance.",
  },
] as const;
