import { askedFoods, pricesForItem, type MarketLookup } from "./monid";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function hitsFor(lookup: MarketLookup, food: string) {
  return lookup.foodHits?.[food] ?? lookup.hits;
}

export function marketProgram(lookup: MarketLookup): string {
  const foods = askedFoods(lookup.query);
  const itemPrices = foods.flatMap((food) => pricesForItem(hitsFor(lookup, food), food).slice(0, 1));
  const headline = itemPrices.length
    ? itemPrices.map((row) => `${row.item} ₦${row.figure.label}`).join(" · ")
    : "No price for the food you asked about";

  const checks = (foods.length ? foods : ["item"]).map((food, i) => {
    const row = itemPrices.find((price) => price.item === food);
    const label = row
      ? `${food}: ₦${row.figure.label}${row.unit ? " / " + row.unit : ""} · ${row.hit.title}`
      : `${food}: not priced in these snippets`;
    return `c${i + 1} = CheckItem(${Boolean(row)}, "${esc(label)}")`;
  });
  const checkRefs = checks.map((_, i) => `c${i + 1}`).join(", ");

  const foodKpis = (foods.length ? foods : []).slice(0, 3).map((food, i) => {
    const row = itemPrices.find((price) => price.item === food);
    const value = row ? `₦${row.figure.label}` : "Not found";
    const hint = row
      ? `${row.unit || "unit not stated"} · ${row.hit.title}`
      : "No snippet named this food beside a price";
    return `k${i + 1} = Kpi("${esc(food)}", "${esc(value)}", "${esc(hint)}")`;
  });

  const kpis = [...foodKpis];
  if (kpis.length === 0) {
    kpis.push(`k1 = Kpi("Asked", "${esc(lookup.query)}", "public pages")`);
    kpis.push(`k2 = Kpi("Results", "${lookup.hits.length}", "Monid pages")`);
    kpis.push(`k3 = Kpi("Monid cost", "$${lookup.costUsd}", "this search")`);
  } else if (kpis.length === 1) {
    const only = itemPrices[0];
    kpis.push(
      `k2 = Kpi("Unit", "${esc(only?.unit || "not stated")}", "${esc(only?.hit.title ?? "public pages")}")`,
    );
    kpis.push(`k3 = Kpi("Monid cost", "$${lookup.costUsd}", "this search")`);
  } else if (kpis.length === 2) {
    kpis.push(`k3 = Kpi("Monid cost", "$${lookup.costUsd}", "this search")`);
  }
  kpis.push(`k4 = Kpi("Ledger", "Unchanged", "credit math stays in code")`);

  return `root = DeskShell([frame, actions, band, checks, note])
frame = ScreenFrame("Market check", "${esc(lookup.query)}", "Only a price written next to the food you asked for.", [ch1, ch2])
ch1 = StatusChip("${esc(headline)}", "${itemPrices.length ? "olive" : "warn"}")
ch2 = StatusChip("Monid · $${lookup.costUsd}", "stone")
b1 = DeskButton("Back to shop", "primary", @ToAssistant("Show my credit desk"))
b2 = DeskButton("Record a sale", "ghost", @ToAssistant("Record a sale: 2 bags of rice 48000 each"))
actions = ActionBar([b1, b2])
${kpis.join("\n")}
band = StatBand([k1, k2, k3, k4])
${checks.join("\n")}
checks = VerifyStrip("Price beside the food name", [${checkRefs}])
note = Callout("info", "A price on a public page is not a sale. Record the sale separately if the trader accepts it.")`;
}

export function marketFailureProgram(message: string): string {
  return `root = DeskShell([frame, actions, note])
frame = ScreenFrame("Market check", "Lookup stopped", "No price was invented.", [ch1])
ch1 = StatusChip("Blocked", "warn")
b1 = DeskButton("Back to shop", "primary", @ToAssistant("Show my credit desk"))
actions = ActionBar([b1])
note = Callout("warn", "${esc(message)}")`;
}
