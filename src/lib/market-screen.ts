import { nairaInSnippet, type MarketLookup } from "./monid";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function marketProgram(lookup: MarketLookup): string {
  const priced = lookup.hits
    .map((hit) => ({ hit, naira: nairaInSnippet(`${hit.title} ${hit.snippet}`) }))
    .find((row) => row.naira);
  const headline = priced?.naira ? `₦${priced.naira}` : "No naira figure in the snippets";
  const source = priced?.hit.title ?? lookup.hits[0]?.title ?? "No public result";

  const checks = lookup.hits
    .map((hit, i) => {
      const naira = nairaInSnippet(`${hit.title} ${hit.snippet}`);
      const label = naira
        ? `${hit.title} · ₦${naira}`
        : `${hit.title} · no naira figure in the snippet`;
      return `c${i + 1} = CheckItem(${Boolean(naira)}, "${esc(label)}")`;
    })
    .join("\n");
  const checkRefs = lookup.hits.map((_, i) => `c${i + 1}`).join(", ");

  return `root = DeskShell([frame, actions, band, checks, note])
frame = ScreenFrame("Market check", "${esc(lookup.query)}", "Public pages from Monid. The shop ledger is unchanged.", [ch1, ch2])
ch1 = StatusChip("${esc(headline)}", "${priced ? "olive" : "warn"}")
ch2 = StatusChip("Monid · ${esc(lookup.provider)}", "stone")
b1 = DeskButton("Back to shop", "primary", @ToAssistant("Show my credit desk"))
b2 = DeskButton("Record a sale", "ghost", @ToAssistant("Record a sale: 2 bags of rice 48000 each"))
actions = ActionBar([b1, b2])
k1 = Kpi("Seen on the page", "${esc(headline)}", "${esc(source)}")
k2 = Kpi("Results", "${lookup.hits.length}", "public pages")
k3 = Kpi("Monid cost", "$${lookup.costUsd}", "this search")
k4 = Kpi("Ledger", "Unchanged", "credit math stays in code")
band = StatBand([k1, k2, k3, k4])
${checks || 'c1 = CheckItem(false, "Monid returned no public pages")'}
checks = VerifyStrip("Read from the Monid snippets", [${checkRefs || "c1"}])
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
