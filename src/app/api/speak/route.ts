import { rejectUntrustedOrigin } from "@/lib/request-guard";

export const runtime = "nodejs";
export const maxDuration = 30;

const MODEL = "gemini-3.8-flash-tts";
const VOICE = "Aoede";

export async function POST(req: Request) {
  const blocked = rejectUntrustedOrigin(req);
  if (blocked) return blocked;

  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    return Response.json({ error: { message: "Speech is not configured" } }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as { text?: string } | null;
  const text = body?.text
    ?.replace(/\s*Monid\s*·\s*\$[\d.]+/gi, "")
    .replace(/\s*Ledger unchanged/gi, "")
    .trim()
    .slice(0, 400);
  if (!text) {
    return Response.json({ error: { message: "text is required" } }, { status: 400 });
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text,
                speechMetadata: { style: "calm and clear" },
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
        },
      }),
    },
  );

  const payload = (await response.json().catch(() => null)) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
    }>;
  } | null;
  const audio = payload?.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
  if (!response.ok || !audio?.data) {
    return Response.json({ error: { message: "Speech failed" } }, { status: 502 });
  }

  const bytes = Buffer.from(audio.data, "base64");
  return new Response(bytes, {
    headers: {
      "Content-Type": audio.mimeType || "audio/wav",
      "Cache-Control": "no-store",
    },
  });
}
