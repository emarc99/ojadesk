/** Server-only Monid client. The key never leaves the server. */

const MONID = "https://api.monid.ai";
const PROVIDER = "search1api";
const ENDPOINT = "/search";
const MAX_COST = 0.02;
const MAX_FOODS = 6;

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
  foodHits?: Record<string, MarketHit[]>;
};

type CacheEntry = { savedAt: number; hits: MarketHit[]; costUsd: number };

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

type FoodDef = { id: string; re: RegExp };

const FOODS: FoodDef[] = [
  { id: "rice", re: /\brice\b/gi },
  { id: "beans", re: /\bbeans?\b/gi },
  { id: "chicken", re: /\bchickens?\b/gi },
  { id: "salad", re: /\bsalads?\b/gi },
  { id: "lettuce", re: /\blettuces?\b/gi },
  { id: "cabbage", re: /\bcabbages?\b/gi },
  { id: "cucumber", re: /\bcucumbers?\b/gi },
  { id: "carrot", re: /\bcarrots?\b/gi },
  { id: "okra", re: /\bokras?\b|\bokro\b/gi },
  { id: "yam", re: /\byams?\b/gi },
  { id: "garri", re: /\bgarr?i\b/gi },
  { id: "eggs", re: /\beggs?\b/gi },
  { id: "tomato", re: /\btomatoes\b|\btomato\b/gi },
  { id: "pepper", re: /\bpeppers?\b/gi },
  { id: "onion", re: /\bonions?\b/gi },
  { id: "oil", re: /\boil\b/gi },
  { id: "fish", re: /\bfish\b/gi },
  { id: "beef", re: /\bbeef\b/gi },
  { id: "goat", re: /\bgoat\b/gi },
  { id: "plantain", re: /\bplantains?\b/gi },
  { id: "maize", re: /\bmaize\b|\bcorn\b/gi },
  { id: "bread", re: /\bbread\b/gi },
  { id: "sugar", re: /\bsugar\b/gi },
  { id: "milk", re: /\bmilk\b/gi },
  { id: "crayfish", re: /\bcrayfish\b/gi },
  { id: "turkey", re: /\bturkeys?\b/gi },
  { id: "potato", re: /\bpotatoes\b|\bpotato\b/gi },
];

function foodById(id: string): FoodDef | undefined {
  return FOODS.find((food) => food.id === id);
}

function cloneRe(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags);
}

/** Foods named in the query, in the order the trader said them. */
export function askedFoods(query: string): string[] {
  const found: Array<{ id: string; index: number }> = [];
  for (const food of FOODS) {
    const match = cloneRe(food.re).exec(query);
    if (match) found.push({ id: food.id, index: match.index });
  }
  return found.sort((a, b) => a.index - b.index).map((row) => row.id);
}

function saladAlias(item: string, foodId: string): boolean {
  return item === "salad" && (foodId === "lettuce" || foodId === "cabbage");
}

function matchRes(item: string): RegExp[] {
  const def = foodById(item);
  if (!def) return [];
  if (item !== "salad") return [def.re];
  return [def.re, foodById("lettuce")!.re, foodById("cabbage")!.re];
}

function foodSearchQuery(food: string): string {
  if (food === "salad") return "price of salad lettuce Lagos market Nigeria";
  return `price of ${food} Lagos market Nigeria`;
}

function otherFoodIndex(text: string, item: string, from: number, toward: "before" | "after"): number {
  let best = -1;
  for (const food of FOODS) {
    if (food.id === item || saladAlias(item, food.id)) continue;
    const re = cloneRe(food.re);
    if (toward === "after") {
      re.lastIndex = from;
      const match = re.exec(text);
      if (match && (best === -1 || match.index < best)) best = match.index;
    } else {
      let match: RegExpExecArray | null;
      while ((match = re.exec(text))) {
        if (match.index >= from) break;
        best = match.index + match[0].length;
      }
    }
  }
  return best;
}

async function runSearch(
  query: string,
  signal?: AbortSignal,
  crawl = 0,
): Promise<{ hits: MarketHit[]; costUsd: number }> {
  const cacheKey = `${query}::${crawl}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.savedAt < HOUR) {
    return { hits: cached.hits, costUsd: cached.costUsd };
  }

  const key = process.env.MONID_API_KEY?.trim();
  if (!key) throw new Error("MONID_API_KEY is not set");

  const response = await fetch(`${MONID}/v1/run`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      provider: PROVIDER,
      endpoint: ENDPOINT,
      input: { query, max_results: 5, crawl_results: crawl },
      maxCost: MAX_COST,
    }),
    signal,
  });

  const body = (await response.json().catch(() => null)) as {
    status?: string;
    cost?: { value?: number };
    price?: { amount?: { value?: number } };
    output?: {
      results?: Array<{ title?: string; link?: string; snippet?: string; content?: string }>;
    };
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
      snippet: `${row.snippet ?? ""} ${row.content ?? ""}`.replace(/\s+/g, " ").trim().slice(0, 1600),
    }));

  const costUsd = body.cost?.value ?? body.price?.amount?.value ?? 0;
  cache.set(cacheKey, { savedAt: Date.now(), hits, costUsd });
  return { hits, costUsd };
}

export async function lookupMarket(prompt: string, signal?: AbortSignal): Promise<MarketLookup> {
  const query = marketQuery(prompt);
  const foods = askedFoods(query).slice(0, MAX_FOODS);
  const searches = foods.length
    ? foods.map((food) => ({ food, query: foodSearchQuery(food) }))
    : [{ food: "", query }];

  const settled = await Promise.allSettled(
    searches.map(async (row) => {
      const first = await runSearch(row.query, signal, 0);
      if (!row.food || pricesForItem(first.hits, row.food).length) return first;
      const crawled = await runSearch(row.query, signal, 2);
      return { hits: crawled.hits, costUsd: first.costUsd + crawled.costUsd };
    }),
  );
  const foodHits: Record<string, MarketHit[]> = {};
  const hits: MarketHit[] = [];
  const seen = new Set<string>();
  let costUsd = 0;
  let anyOk = false;
  let lastError = "Monid lookup failed";

  settled.forEach((result, i) => {
    const food = searches[i].food;
    if (result.status !== "fulfilled") {
      lastError = result.reason instanceof Error ? result.reason.message : lastError;
      if (food) foodHits[food] = [];
      return;
    }
    anyOk = true;
    costUsd += result.value.costUsd;
    if (food) foodHits[food] = result.value.hits;
    for (const hit of result.value.hits) {
      if (seen.has(hit.link)) continue;
      seen.add(hit.link);
      hits.push(hit);
    }
  });

  if (!anyOk) throw new Error(lastError);

  return {
    query,
    provider: PROVIDER,
    endpoint: ENDPOINT,
    costUsd: Number(costUsd.toFixed(4)),
    hits,
    foodHits: foods.length ? foodHits : undefined,
  };
}

export type NairaFigure = {
  amount: number;
  label: string;
  fromFloor: boolean;
  bag: boolean;
};

function pushFigure(figures: NairaFigure[], text: string, index: number, raw: string, token: string, suffix?: string) {
  const amountBase = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(amountBase) || amountBase <= 0) return;
  const unit = suffix?.toLowerCase();
  const amount = unit === "k" ? amountBase * 1_000 : unit === "m" ? amountBase * 1_000_000 : amountBase;
  const before = text.slice(Math.max(0, index - 18), index);
  const around = text.slice(Math.max(0, index - 28), index + token.length + 18);
  figures.push({
    amount,
    label: amount.toLocaleString("en-NG"),
    fromFloor: /(?:^|[^\w])from\s*$/i.test(before),
    bag: /\b(\d+\s?kg|bag|per\s*kg|\/\s*kg)\b/i.test(around),
  });
}

/** Naira figures in a snippet. `N320k` is 320,000. A listing that starts "From ₦" is a floor. */
export function nairaFigures(text: string): NairaFigure[] {
  const figures: NairaFigure[] = [];
  const marked = /(?:₦|\bNGN|\bN)\s?([\d,]+(?:\.\d+)?)\s*([kKmM])?/gi;
  for (const match of text.matchAll(marked)) {
    pushFigure(figures, text, match.index, match[1], match[0], match[2]);
  }
  const named = /([\d,]+(?:\.\d+)?)\s*naira\b/gi;
  for (const match of text.matchAll(named)) {
    if (figures.some((row) => row.amount === Number(match[1].replace(/,/g, "")))) continue;
    pushFigure(figures, text, match.index, match[1], match[0]);
  }
  return figures;
}

/** Best figure in one snippet, or null when the snippet has none. */
export function nairaInSnippet(snippet: string): string | null {
  return nairaFigures(snippet)[0]?.label ?? null;
}

export type ItemPrice = {
  item: string;
  hit: MarketHit;
  figure: NairaFigure;
  unit: string;
};

const DISTRACTOR = /\b(indomie|noodles?|flavou?r|seasoning|spaghetti|seeds?)\b/i;

function perKgFigure(window: string): NairaFigure | null {
  const match = window.match(/([\d,]+(?:\.\d+)?)\s*(?:per\s*kg|\/\s*kg)\b/i);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount < 500) return null;
  return {
    amount,
    label: amount.toLocaleString("en-NG"),
    fromFloor: false,
    bag: true,
  };
}

function unitIn(window: string): string {
  return window.match(/\b(\d+\s?kg|50kg|100kg|25kg|derica|paint|bag|per\s*kg)\b/i)?.[1] ?? "";
}

function pickFigure(window: string): NairaFigure | null {
  const figures = nairaFigures(window).filter((row) => !row.fromFloor && row.amount >= 500);
  return figures[0] ?? perKgFigure(window);
}

/** Price written next to the named food. A rice figure on the same page is not a beans price. */
export function pricesForItem(hits: MarketHit[], item: string): ItemPrice[] {
  const patterns = matchRes(item);
  if (!patterns.length) return [];
  const found: ItemPrice[] = [];
  for (const hit of hits) {
    for (const text of [hit.title, hit.snippet]) {
      for (const pattern of patterns) {
      const itemRe = cloneRe(pattern);
      for (const match of text.matchAll(itemRe)) {
        const afterFood = match.index + match[0].length;
        const prev = otherFoodIndex(text, item, match.index, "before");
        const next = otherFoodIndex(text, item, afterFood, "after");
        const start = Math.max(prev === -1 ? 0 : prev, match.index - 80);
        const end = Math.min(next === -1 ? text.length : next, afterFood + 160);
        const window = text.slice(start, end);
        if (DISTRACTOR.test(window)) continue;
        const after = text.slice(match.index, end);
        const figure = pickFigure(after) ?? pickFigure(window);
        if (!figure) continue;
        found.push({ item, hit, figure, unit: unitIn(window) });
      }
      }
    }
  }
  return found;
}

/** Headline price: skip marketplace "from" floors, and prefer a bag price of at least ₦10,000. */
export function headlineFigure(hits: MarketHit[]): { hit: MarketHit; figure: NairaFigure } | null {
  const rows = hits.flatMap((hit) =>
    nairaFigures(`${hit.title} ${hit.snippet}`).map((figure) => ({ hit, figure })),
  );
  if (!rows.length) return null;
  const solid = rows.filter((row) => !row.figure.fromFloor);
  const pool = solid.length ? solid : rows;
  const bags = pool.filter((row) => row.figure.bag && row.figure.amount >= 10_000);
  const priced = pool.filter((row) => row.figure.amount >= 10_000);
  return (bags[0] ?? priced[0] ?? pool[0]) ?? null;
}
