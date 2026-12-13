import type { SaleReceipt, ShopInput } from "./credit-engine";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 12, 12, 0, 0);

function sale(
  id: string,
  item: string,
  amountUsdc: number,
  payer: string,
  daysAgo: number,
): SaleReceipt {
  return {
    id,
    item,
    amountUsdc,
    payer,
    ts: now - daysAgo * DAY,
  };
}

export const TRADERS: Record<string, ShopInput> = {
  strong: {
    id: "strong",
    name: "Mama Bisi Provisions",
    completedAdvances: 1,
    sales: [
      sale("s1", "Rice 50kg", 18.2, "cust_ade", 1),
      sale("s2", "Palm oil", 9.4, "cust_chi", 2),
      sale("s3", "Beans", 7.1, "cust_tunde", 3),
      sale("s4", "Garri", 5.5, "cust_ade", 4),
      sale("s5", "Pepper crate", 12.0, "cust_ngozi", 5),
      sale("s6", "Tomatoes", 8.3, "cust_chi", 6),
      sale("s7", "Onions", 6.2, "cust_femi", 7),
      sale("s8", "Groundnut oil", 11.5, "cust_tunde", 8),
      sale("s9", "Semolina", 4.8, "cust_ade", 9),
      sale("s10", "Milk carton", 3.9, "cust_ngozi", 10),
      sale("s11", "Sugar", 5.2, "cust_femi", 11),
      sale("s12", "Spaghetti", 6.7, "cust_chi", 12),
    ],
  },
  average: {
    id: "average",
    name: "Kiosk 14 · Computer Village",
    completedAdvances: 0,
    sales: [
      sale("a1", "Phone case", 4.2, "cust_u1", 1),
      sale("a2", "Charger", 6.5, "cust_u2", 2),
      sale("a3", "Earbuds", 9.0, "cust_u3", 3),
      sale("a4", "Screen guard", 3.1, "cust_u1", 5),
      sale("a5", "Power bank", 11.0, "cust_u4", 6),
      sale("a6", "USB cable", 2.4, "cust_u2", 8),
    ],
  },
  new: {
    id: "new",
    name: "New stall · Alaba",
    completedAdvances: 0,
    sales: [
      sale("n1", "Adapters", 3.5, "cust_x1", 1),
      sale("n2", "Cables", 2.8, "cust_x1", 2),
    ],
  },
  warned: {
    id: "warned",
    name: "Risky Mart",
    completedAdvances: 0,
    linkedPayers: ["cust_self"],
    sales: [
      sale("w1", "Goods", 10, "cust_a", 1),
      sale("w2", "Goods", 10, "cust_b", 2),
      sale("w3", "Goods", 10, "cust_c", 3),
      sale("w4", "Goods", 10, "cust_self", 4),
      sale("w5", "Goods", 10, "cust_d", 5),
      sale("w6", "Goods", 10, "cust_e", 6),
    ],
  },
};

export const DEMO_TRADER_ID = "strong";

export function getTrader(id: string): ShopInput {
  return TRADERS[id] ?? TRADERS.strong;
}

export function listTraderIds(): string[] {
  return Object.keys(TRADERS);
}
