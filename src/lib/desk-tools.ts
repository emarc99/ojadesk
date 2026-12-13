import { tool } from "ai";
import { z } from "zod/v4";

import {
  buildInvoice,
  computeShopCredit,
  simulateAdvance,
  lenderNote,
} from "./credit-engine";
import { getTrader, listTraderIds } from "./mock-traders";

export const deskTools = {
  get_shop_credit: tool({
    description:
      "Load the merchant credit snapshot for a trader profile (score, eligibility, max advance, needs, spark).",
    inputSchema: z.object({
      traderId: z
        .string()
        .describe(`Trader id: ${listTraderIds().join(", ")}`)
        .default("strong"),
      extraSalesJson: z
        .string()
        .optional()
        .describe("Optional JSON array of extra SaleReceipt objects from the session."),
    }),
    execute: ({ traderId, extraSalesJson }) => {
      const base = getTrader(traderId);
      const extra = extraSalesJson ? (JSON.parse(extraSalesJson) as typeof base.sales) : [];
      const credit = computeShopCredit({ ...base, sales: [...base.sales, ...extra] });
      return credit;
    },
  }),
  parse_sale: tool({
    description: "Parse a natural-language sale into an invoice with code verification checks.",
    inputSchema: z.object({
      raw: z.string().describe("Spoken sale, e.g. 2 bags of rice 48000 each"),
    }),
    execute: ({ raw }) => buildInvoice(raw),
  }),
  simulate_advance: tool({
    description: "Simulate an advance amount against the shop's maxAdvance from get_shop_credit.",
    inputSchema: z.object({
      amount: z.number(),
      maxAdvance: z.number(),
      avgSale: z.number().optional(),
    }),
    execute: ({ amount, maxAdvance, avgSale }) =>
      simulateAdvance(amount, maxAdvance, avgSale ?? 12),
  }),
  build_lender_note: tool({
    description: "Write a lender memo and verify every digit against the credit + simulation facts.",
    inputSchema: z.object({
      traderId: z.string().default("strong"),
      amount: z.number(),
      extraSalesJson: z.string().optional(),
    }),
    execute: ({ traderId, amount, extraSalesJson }) => {
      const base = getTrader(traderId);
      const extra = extraSalesJson ? (JSON.parse(extraSalesJson) as typeof base.sales) : [];
      const credit = computeShopCredit({ ...base, sales: [...base.sales, ...extra] });
      const sim = simulateAdvance(amount, credit.maxAdvance || amount);
      return lenderNote(credit, sim);
    },
  }),
} as const;

/** Browser toolProvider map hitting /api/tools/* */
export function createToolProvider(getSessionJson: () => string) {
  const call =
    (name: string) =>
    async (args: Record<string, unknown>) => {
      const res = await fetch(`/api/tools/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...args, sessionJson: getSessionJson() }),
      });
      if (!res.ok) throw new Error(`${name} failed`);
      return res.json();
    };

  return {
    get_shop_credit: call("get_shop_credit"),
    simulate_advance: call("simulate_advance"),
    parse_sale: call("parse_sale"),
    list_sales: call("list_sales"),
    mark_paid: call("mark_paid"),
  };
}
