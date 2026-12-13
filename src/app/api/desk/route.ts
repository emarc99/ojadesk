import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { stepCountIs, streamText } from "ai";

import { deskTools } from "@/lib/desk-tools";
import { goldenProgram, parseAmount } from "@/lib/golden-screens";
import { DEFAULT_MODEL, resolveRequestedModel } from "@/lib/models";
import { promptOptions } from "@/lib/prompt-options";
import { defaultSession, type ShopSession } from "@/lib/shop-state";

const { promptOptions: _specPrompt, ...library } = librarySpec;

export const runtime = "nodejs";

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin && process.env.NODE_ENV === "production") {
    return new Response("Forbidden", { status: 403 });
  }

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
    ...defaultSession(body.demoMode ?? true),
    ...body.session,
    lastAdvanceAmount: parseAmount(prompt, body.session?.lastAdvanceAmount ?? 25),
  };

  const demoMode = body.demoMode ?? session.demoMode ?? true;
  const apiKey = process.env.THESYS_API_KEY?.trim();

  // Demo Mode or missing key: stream golden OpenUI Lang so demos never flop.
  if (body.forceGolden || demoMode || !apiKey || process.env.OJADESK_FORCE_GOLDEN === "1") {
    return streamTextProgram(goldenProgram(prompt, session));
  }

  const model = resolveRequestedModel(body.model) ?? DEFAULT_MODEL;
  const openai = createOpenAI({
    baseURL: "https://api.thesys.dev/v1",
    apiKey,
  });

  const shopContext = JSON.stringify({
    traderId: session.traderId,
    extraSales: session.extraSales,
    lastAdvanceAmount: session.lastAdvanceAmount,
  });

  try {
    const result = streamText({
      model: openai.chat(model),
      system: generateSystemPrompt({
        cloud: true,
        library,
        promptOptions: {
          ...promptOptions,
          preamble: `${promptOptions.preamble}\n\nCurrent shop session JSON (use get_shop_credit / parse_sale / simulate_advance tools):\n${shopContext}`,
        },
      }),
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
      tools: deskTools,
      stopWhen: stepCountIs(6),
      abortSignal: req.signal,
    });

    // Prefer text stream of OpenUI Lang for the custom Renderer.
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of result.textStream) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        } catch (error) {
          console.error("desk stream failed, falling back to golden", error);
          controller.enqueue(encoder.encode(goldenProgram(prompt, session)));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Ojadesk-Mode": "live",
      },
    });
  } catch (error) {
    console.error("desk route error", error);
    return streamTextProgram(goldenProgram(prompt, session));
  }
}

function streamTextProgram(program: string): Response {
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
      "X-Ojadesk-Mode": "golden",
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
