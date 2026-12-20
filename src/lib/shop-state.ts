import {
  buildInvoice,
  computeShopCredit,
  simulateAdvance,
  type SaleReceipt,
  type ShopCredit,
  type ShopInput,
} from "./credit-engine";
import { DEMO_TRADER_ID, getTrader } from "./mock-traders";

export const SHOP_STORAGE_KEY = "ojadesk.shop.v1";

export type ShopSession = {
  traderId: string;
  demoMode: boolean;
  /** 2 = live Gemini is the default. Older saves had demo mode stuck on. */
  sessionVersion?: number;
  extraSales: SaleReceipt[];
  lastInvoice: ReturnType<typeof buildInvoice> | null;
  lastAdvanceAmount: number;
};

export function defaultSession(demoMode = false): ShopSession {
  return {
    traderId: DEMO_TRADER_ID,
    demoMode,
    sessionVersion: 2,
    extraSales: [],
    lastInvoice: null,
    lastAdvanceAmount: 25,
  };
}

export function loadSession(): ShopSession {
  if (typeof window === "undefined") return defaultSession(false);
  try {
    const raw = window.localStorage.getItem(SHOP_STORAGE_KEY);
    if (!raw) return defaultSession(false);
    const parsed = JSON.parse(raw) as Partial<ShopSession>;
    const legacy = parsed.sessionVersion !== 2;
    return {
      ...defaultSession(false),
      ...parsed,
      demoMode: legacy ? false : Boolean(parsed.demoMode),
      sessionVersion: 2,
      extraSales: parsed.extraSales ?? [],
    };
  } catch {
    return defaultSession(false);
  }
}

export function saveSession(session: ShopSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SHOP_STORAGE_KEY, JSON.stringify(session));
}

export function resolveShop(session: ShopSession): ShopInput {
  const base = getTrader(session.traderId);
  return {
    ...base,
    sales: [...base.sales, ...session.extraSales],
  };
}

export function shopSnapshot(session: ShopSession): {
  credit: ShopCredit;
  session: ShopSession;
} {
  return { credit: computeShopCredit(resolveShop(session)), session };
}

export function parseAndStageSale(session: ShopSession, raw: string): ShopSession {
  const invoice = buildInvoice(raw);
  return { ...session, lastInvoice: invoice };
}

export function markInvoicePaid(session: ShopSession): ShopSession {
  if (!session.lastInvoice) return session;
  const receipt: SaleReceipt = {
    id: `local_${Date.now()}`,
    item: session.lastInvoice.lines.map((l) => l.item).join(", ") || "Sale",
    amountUsdc: session.lastInvoice.totalUsdc,
    payer: `cust_local_${(session.extraSales.length % 7) + 1}`,
    ts: Date.now(),
  };
  return {
    ...session,
    extraSales: [...session.extraSales, receipt],
    lastInvoice: null,
  };
}

export function runSimulate(session: ShopSession, amount?: number) {
  const credit = computeShopCredit(resolveShop(session));
  const amt = amount ?? session.lastAdvanceAmount ?? Math.min(25, credit.maxAdvance || 10);
  return {
    credit,
    simulation: simulateAdvance(amt, credit.maxAdvance || amt),
  };
}
