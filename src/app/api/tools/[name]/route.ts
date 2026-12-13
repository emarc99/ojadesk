import {
  buildInvoice,
  computeShopCredit,
  simulateAdvance,
} from "@/lib/credit-engine";
import { getTrader } from "@/lib/mock-traders";
import { defaultSession, type ShopSession } from "@/lib/shop-state";

export const runtime = "nodejs";

function parseSession(body: Record<string, unknown>): ShopSession {
  if (typeof body.sessionJson === "string") {
    try {
      return { ...defaultSession(), ...(JSON.parse(body.sessionJson) as ShopSession) };
    } catch {
      return defaultSession();
    }
  }
  return defaultSession();
}

function shopFromSession(session: ShopSession) {
  const base = getTrader(session.traderId);
  return { ...base, sales: [...base.sales, ...session.extraSales] };
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ name: string }> },
) {
  const origin = req.headers.get("origin");
  if (!origin && process.env.NODE_ENV === "production") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const { name } = await ctx.params;
  const body = (await req.json()) as Record<string, unknown>;
  const session = parseSession(body);
  const shop = shopFromSession(session);
  const credit = computeShopCredit(shop);

  switch (name) {
    case "get_shop_credit":
      return Response.json(credit);
    case "list_sales":
      return Response.json({ rows: credit.recentSales });
    case "simulate_advance": {
      const amount = Number(body.amount ?? session.lastAdvanceAmount ?? 25);
      const maxAdvance = Number(body.maxAdvance ?? credit.maxAdvance);
      return Response.json(simulateAdvance(amount, maxAdvance, Number(body.avgSale ?? 12)));
    }
    case "parse_sale": {
      const raw = String(body.raw ?? "");
      return Response.json(buildInvoice(raw));
    }
    case "mark_paid": {
      return Response.json({
        ok: true,
        message: "Client should call MarkPaid locally; server ack only.",
      });
    }
    default:
      return Response.json({ error: `Unknown tool ${name}` }, { status: 404 });
  }
}
