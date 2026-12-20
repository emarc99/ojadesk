import librarySpec from "@/generated/spec.json";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { streamText } from "ai";

import { computeShopCredit } from "@/lib/credit-engine";
import { goldenProgram, parseAmount } from "@/lib/golden-screens";
import { marketFailureProgram, marketProgram } from "@/lib/market-screen";
import { isMarketPrompt, lookupMarket } from "@/lib/monid";
import { promptOptions } from "@/lib/prompt-options";
import { rejectUntrustedOrigin } from "@/lib/request-guard";
import { defaultSession, resolveShop, type ShopSession } from "@/lib/shop-state";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

const { promptOptions: _specPrompt, ...library } = librarySpec;

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = rejectUntrustedOrigin(req);
  if (blocked) return blocked;

  const body = (await req.json()) as {
    prompt?: string;
    session?: ShopSession;
    demoMode?: boolean;
    model?: unknown;
    forceGolden?: boolean;
  };

  const prompt = body.prompt?.trim();
  if (!prompt) {
    return Response.json({ error: { message: "prompt is required" } }, { status: 400 });
  }

  const session: ShopSession = {
    ...defaultSession(body.demoMode ?? false),
    ...body.session,
    lastAdvanceAmount: parseAmount(prompt, body.session?.lastAdvanceAmount ?? 25),
  };

  if (isMarketPrompt(prompt)) {
    try {
      const lookup = await lookupMarket(prompt, req.signal);
      return streamTextProgram(marketProgram(lookup), "live");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Monid lookup failed";
      console.error("monid lookup failed", message);
      return streamTextProgram(marketFailureProgram(message), "live");
    }
  }

  const demoMode = body.demoMode ?? session.demoMode ?? false;
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (body.forceGolden || demoMode || process.env.OJADESK_FORCE_GOLDEN === "1" || !geminiKey) {
    return streamTextProgram(goldenProgram(prompt, session), "golden");
  }

  const credit = computeShopCredit(resolveShop(session));
  const facts = JSON.stringify({
    traderId: session.traderId,
    name: credit.name,
    score: credit.score,
    eligible: credit.eligible,
    maxAdvance: credit.maxAdvance,
    stats: credit.stats,
    needs: credit.needs,
    warning: credit.warning,
    recentSales: credit.recentSales,
    spark: credit.spark,
    lastAdvanceAmount: session.lastAdvanceAmount,
    lastInvoice: session.lastInvoice,
  });

  try {
    const text = await completeWithGemini(geminiKey, prompt, facts, req.signal);
    if (!looksLikeOpenUI(text)) {
      console.error("gemini returned non-lang, length", text.length);
      return streamTextProgram(goldenProgram(prompt, session), "golden");
    }
    return streamTextProgram(text, "live");
  } catch (error) {
    console.error("desk route error", error);
    return streamTextProgram(goldenProgram(prompt, session), "golden");
  }
}

async function completeWithGemini(
  apiKey: string,
  prompt: string,
  facts: string,
  signal: AbortSignal,
): Promise<string> {
  const google = createGoogleGenerativeAI({ apiKey });
  const system = generateSystemPrompt({
    cloud: false,
    library,
    promptOptions: {
      ...promptOptions,
      preamble: `${promptOptions.preamble}

You are live. Every money figure in the UI must come from the shop facts below. Never invent scores, volumes, fees, or caps. Do not call tools.
Reply with OpenUI Lang only. No markdown, no commentary.
Shop facts JSON:
${facts}`,
    },
  });

  let lastError: unknown;
  for (const modelId of [GEMINI_MODEL]) {
    try {
      const result = streamText({
        model: google(modelId),
        system,
        messages: [{ role: "user", content: prompt }],
        abortSignal: signal,
      });
      const text = (await result.text).trim();
      if (text) return text;
    } catch (error) {
      lastError = error;
      console.error(`gemini ${modelId} failed`, error);
    }
  }
  throw lastError ?? new Error("Gemini returned no text");
}

function looksLikeOpenUI(text: string): boolean {
  return /DeskShell|ScreenFrame|ScoreHero|SalesSpark|InvoicePanel|AdvanceControls|LenderNote|CheatPanel/.test(
    text,
  );
}

function streamTextProgram(program: string, mode: "golden" | "live" = "golden"): Response {
  const encoder = new TextEncoder();
  const chunks = chunkProgram(program);
  const stream = new ReadableStream({
    async start(controller) {
      for (const part of chunks) {
        controller.enqueue(encoder.encode(part));
        await new Promise((r) => setTimeout(r, 12));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Ojadesk-Mode": mode,
    },
  });
}

function chunkProgram(program: string): string[] {
  const lines = program.split("\n");
  const out: string[] = [];
  let buf = "";
  for (const line of lines) {
    buf += (buf ? "\n" : "") + line;
    if (buf.length > 80) {
      out.push(buf + "\n");
      buf = "";
    }
  }
  if (buf) out.push(buf);
  return out.length ? out : [program];
}
