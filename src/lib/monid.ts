/** Server-only Monid client. The key never leaves the server. */

const MONID = "https://api.monid.ai";
const PROVIDER = "search1api";
const ENDPOINT = "/search";
const MAX_COST = 0.01;

export type MarketHit = {
  title: string;
  link: string;
  snippet: string;
};

export type MarketLookup = {
  query: string;
  provider: string;
  endpoint: string;
  costUsd: number;
  hits: MarketHit[];
};

type CacheEntry = { savedAt: number; value: MarketLookup };

const cache = new Map<string, CacheEntry>();
const HOUR = 60 * 60 * 1000;

export function isMarketPrompt(prompt: string): boolean {
  return /\b(price|prices|market rate|selling for|going rate|how much is)\b/i.test(prompt);
}

export function marketQuery(prompt: string): string {
  const cleaned = prompt.replace(/[?!.]+$/g, "").trim();
  if (/lagos|nigeria|naira|₦/i.test(cleaned)) return cleaned;
  return `${cleaned} Lagos market Nigeria`;
}

export async function lookupMarket(prompt: string, signal?: AbortSignal): Promise<MarketLookup> {
  const key = process.env.MONID_API_KEY?.trim();
  if (!key) throw new Error("MONID_API_KEY is not set");

  const query = marketQuery(prompt);
  const cached = cache.get(query);
  if (cached && Date.now() - cached.savedAt < HOUR) return cached.value;

  const response = await fetch(`${MONID}/v1/run`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      provider: PROVIDER,
      endpoint: ENDPOINT,
      input: { query, max_results: 5, crawl_results: 0 },
      maxCost: MAX_COST,
    }),
    signal,
  });

  const body = (await response.json().catch(() => null)) as {
    status?: string;
    cost?: { value?: number };
    price?: { amount?: { value?: number } };
    output?: { results?: Array<{ title?: string; link?: string; snippet?: string }> };
    error?: { message?: string };
  } | null;

  if (!response.ok || body?.status !== "COMPLETED") {
    const message = body?.error?.message || `Monid run failed (${response.status})`;
    throw new Error(message);
  }

  const hits = (body.output?.results ?? [])
    .filter((row) => row.title && row.link)
    .slice(0, 5)
    .map((row) => ({
      title: row.title!.slice(0, 140),
      link: row.link!,
      snippet: (row.snippet ?? "").slice(0, 280),
    }));

  const value: MarketLookup = {
    query,
    provider: PROVIDER,
    endpoint: ENDPOINT,
    costUsd: body.cost?.value ?? body.price?.amount?.value ?? 0,
    hits,
  };
  cache.set(query, { savedAt: Date.now(), value });
  return value;
}

/** First naira figure written in a result snippet. Null when the snippet has none. */
export function nairaInSnippet(snippet: string): string | null {
  const match = snippet.match(/(?:₦|N)\s?([\d,]+(?:\.\d+)?)/i);
  return match ? match[1] : null;
}
