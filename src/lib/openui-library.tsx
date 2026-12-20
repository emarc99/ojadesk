"use client";

import {
  action,
  createLibrary,
  defineAction,
  defineComponent,
  reactive,
  useStateField,
  useTriggerAction,
} from "@openuidev/react-lang";
import { useId, useState } from "react";
import { z } from "zod/v4";

import { simulateAdvance, type AdvanceSimulation } from "./credit-engine";

const CheckItem = defineComponent({
  name: "CheckItem",
  description: "One verification or eligibility row. ok true draws a pass mark; false draws a block.",
  props: z.object({
    ok: z.boolean(),
    label: z.string(),
  }),
  component: ({ props }) => (
    <li className={`oja-check ${props.ok ? "is-ok" : "is-bad"}`}>
      <span className="oja-check-mark" aria-hidden>
        {props.ok ? "✓" : "!"}
      </span>
      <span>{props.label}</span>
    </li>
  ),
});

const VerifyStrip = defineComponent({
  name: "VerifyStrip",
  description:
    "Olive code-audit console. Required on every money screen (sale, advance, confirm). Pass CheckItems whose labels restate figures the engine already computed.",
  props: z.object({
    title: z.string().optional(),
    items: z.array(CheckItem.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-verify">
      <p className="oja-label">{props.title ?? "Checked by code"}</p>
      <ul>{renderNode(props.items)}</ul>
    </div>
  ),
});

const StatusChip = defineComponent({
  name: "StatusChip",
  description:
    "Inline status chip beside a screen lede. tone is olive, coral, stone, or warn. Not a button.",
  props: z.object({
    label: z.string(),
    tone: z.enum(["olive", "coral", "stone", "warn"]).optional(),
  }),
  component: ({ props }) => (
    <span className={`oja-status is-${props.tone ?? "stone"}`}>{props.label}</span>
  ),
});

const ScoreHero = defineComponent({
  name: "ScoreHero",
  description: "Credit score instrument out of 100, with a segmented meter and a short status line.",
  props: z.object({
    score: z.number(),
    subtitle: z.string().optional(),
  }),
  component: ({ props }) => {
    const pct = Math.min(100, Math.max(0, props.score));
    const blocks = 16;
    const filled = Math.round((pct / 100) * blocks);
    return (
      <section className="oja-score">
        <div className="oja-score-head">
          <p className="oja-label">Credit score</p>
          {props.subtitle ? <span className="oja-pill">{props.subtitle}</span> : null}
        </div>
        <div className="oja-score-row">
          <span className="oja-score-num">{Math.round(props.score)}</span>
          <span className="oja-score-den">/ 100</span>
        </div>
        <div className="oja-meter" aria-hidden>
          {Array.from({ length: blocks }, (_, i) => {
            const on = i < filled;
            const hot = on && i >= filled - 2;
            return (
              <span
                key={i}
                className={hot ? "is-hot" : on ? "is-on" : ""}
                style={on ? { animationDelay: `${i * 28}ms` } : undefined}
              />
            );
          })}
        </div>
      </section>
    );
  },
});

const Kpi = defineComponent({
  name: "Kpi",
  description: "One metric cell: label, preformatted value, optional hint. Values must come from the engine.",
  props: z.object({
    label: z.string(),
    value: z.string(),
    hint: z.string().optional(),
  }),
  component: ({ props }) => (
    <div className="oja-kpi">
      <p className="oja-label">{props.label}</p>
      <p className="oja-kpi-value">{props.value}</p>
      {props.hint ? <p className="oja-kpi-hint">{props.hint}</p> : null}
    </div>
  ),
});

const KpiRow = defineComponent({
  name: "KpiRow",
  description: "Loose row of KPI cells. Prefer StatBand for the credit desk.",
  props: z.object({
    items: z.array(Kpi.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-stat-band">{renderNode(props.items)}</div>
  ),
});

const StatBand = defineComponent({
  name: "StatBand",
  description:
    "Full-width metric band under the screen header. Four Kpi cells: sales, customers, volume, max advance.",
  props: z.object({
    items: z.array(Kpi.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-stat-band">{renderNode(props.items)}</div>
  ),
});

function prettyDay(raw: string): string {
  const iso = /^\d{2}-\d{2}$/.test(raw) ? `2026-${raw}` : raw.slice(0, 10);
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function chartPoints(volumes: number[], width: number, height: number) {
  const max = Math.max(...volumes, 1);
  const padX = 14;
  const padTop = 18;
  const padBot = 10;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBot;
  return volumes.map((volume, i) => {
    const x = volumes.length === 1 ? width / 2 : padX + (i / (volumes.length - 1)) * innerW;
    const y = padTop + (1 - volume / max) * innerH;
    return { x, y, volume };
  });
}

function smoothLine(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

const SalesSpark = defineComponent({
  name: "SalesSpark",
  description:
    "Area chart of recent daily USDC volume. Pass parallel day labels and volumes from the shop spark.",
  props: z.object({
    title: z.string().optional(),
    days: z.array(z.string()),
    volumes: z.array(z.number()),
  }),
  component: ({ props }) => {
    const [active, setActive] = useState<number | null>(null);
    const gradId = `oja-vol-${useId().replace(/:/g, "")}`;
    const width = 640;
    const height = 168;
    const points = chartPoints(props.volumes, width, height);
    const line = smoothLine(points);
    const last = points.at(-1);
    const first = points[0];
    const area =
      points.length > 0 && last && first
        ? `${line} L ${last.x} ${height - 8} L ${first.x} ${height - 8} Z`
        : "";
    const total = props.volumes.reduce((sum, n) => sum + n, 0);
    const labelAt = [0, Math.floor((props.days.length - 1) / 2), props.days.length - 1].filter(
      (i, idx, all) => i >= 0 && all.indexOf(i) === idx,
    );
    const hover = active != null ? points[active] : null;
    const hoverDay = active != null ? prettyDay(props.days[active] ?? "") : null;

    return (
      <div className="oja-panel oja-spark">
        <div className="oja-panel-head">
          <p className="oja-label">{props.title || "Volume"}</p>
          <p className="oja-chart-readout">
            {hover && hoverDay ? (
              <>
                <strong>{hover.volume}</strong> USDC · {hoverDay}
              </>
            ) : (
              <>
                <strong>{Math.round(total * 10) / 10}</strong> USDC · {props.days.length} days
              </>
            )}
          </p>
        </div>
        {points.length === 0 ? (
          <p className="oja-muted oja-tiny">No sales in this window.</p>
        ) : (
          <>
            <svg
              className="oja-chart"
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`${props.title || "Volume"} over ${props.days.length} days`}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e8ff47" stopOpacity="0.9" />
                  <stop offset="55%" stopColor="#0f766e" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#0f766e" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <line
                x1="14"
                x2={width - 14}
                y1={height - 8}
                y2={height - 8}
                className="oja-chart-base"
              />
              <path d={area} fill={`url(#${gradId})`} className="oja-chart-area" />
              <path d={line} className="oja-chart-line" pathLength="1" />
              {points.map((point, i) => (
                <g key={`${props.days[i]}-${i}`}>
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={active === i ? 5.5 : 3.2}
                    className={`oja-chart-dot ${active === i ? "is-on" : ""}`}
                  />
                  <rect
                    x={point.x - (width / points.length) / 2}
                    y="0"
                    width={width / points.length}
                    height={height}
                    className="oja-chart-hit"
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive(null)}
                  >
                    <title>
                      {prettyDay(props.days[i] ?? "")}: {point.volume} USDC
                    </title>
                  </rect>
                </g>
              ))}
            </svg>
            <div className="oja-chart-axis">
              {labelAt.map((i) => (
                <span key={i}>{prettyDay(props.days[i] ?? "")}</span>
              ))}
            </div>
          </>
        )}
      </div>
    );
  },
});

const NeedList = defineComponent({
  name: "NeedList",
  description:
    "Eligibility checklist. Title may be empty when a SectionHead already names the column.",
  props: z.object({
    title: z.string().optional(),
    items: z.array(CheckItem.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-panel oja-needs">
      {props.title ? <p className="oja-label">{props.title}</p> : null}
      <ul>{renderNode(props.items)}</ul>
    </div>
  ),
});

const InvoiceLine = defineComponent({
  name: "InvoiceLine",
  description: "One invoice line: qty and item on the left, formatted amount on the right.",
  props: z.object({
    label: z.string(),
    amount: z.string(),
  }),
  component: ({ props }) => (
    <div className="oja-invoice-line">
      <span>{props.label}</span>
      <strong>{props.amount}</strong>
    </div>
  ),
});

const InvoicePanel = defineComponent({
  name: "InvoicePanel",
  description: "Sale invoice with lines, total, and a nested VerifyStrip. Always include the strip.",
  props: z.object({
    title: z.string(),
    total: z.string(),
    lines: z.array(InvoiceLine.ref),
    checks: VerifyStrip.ref,
  }),
  component: ({ props, renderNode }) => (
    <article className="oja-card oja-invoice">
      <div className="oja-invoice-top">
        <p className="oja-label">Invoice</p>
        <p className="oja-invoice-tag">Draft · code re-adds</p>
      </div>
      <h2>{props.title}</h2>
      <div className="oja-invoice-lines">{renderNode(props.lines)}</div>
      <div className="oja-invoice-total">
        <span>Total</span>
        <strong>{props.total}</strong>
      </div>
      {renderNode(props.checks)}
    </article>
  ),
});

const AdvanceControls = defineComponent({
  name: "AdvanceControls",
  description:
    "Working-capital instrument. maxAdvance and amount are numbers from the credit engine. Dragging the slider recomputes fee, risk, and the repayment track in the browser — zero model calls.",
  props: z.object({
    maxAdvance: z.number(),
    amount: reactive(z.number().optional()),
    avgSale: z.number().optional(),
  }),
  component: ({ props }) => {
    const field = useStateField("advance_amount", props.amount);
    const trigger = useTriggerAction();
    const max = Math.max(0, props.maxAdvance);
    const suggested =
      max <= 0 ? 0 : Math.min(Number(props.amount ?? Math.min(25, max)), max);
    const amount = Math.min(Number(field.value ?? suggested), max || 0);
    const sim: AdvanceSimulation = simulateAdvance(amount, max, props.avgSale ?? 12);
    const canRequest = max > 0 && sim.withinCap;

    if (max <= 0) {
      return (
        <section className="oja-advance is-blocked">
          <p className="oja-label">Advance simulator</p>
          <h2>Not eligible yet</h2>
          <p className="oja-warn">
            Finish the eligibility list on the credit desk before drawing capital.
          </p>
        </section>
      );
    }

    const steps = sim.steps.slice(0, 6);

    return (
      <section className="oja-advance">
        <div className="oja-advance-amount">
          <p className="oja-label">Amount</p>
          <div className="oja-score-row">
            <span className="oja-score-num oja-advance-num">{sim.amount}</span>
            <span className="oja-score-den">USDC</span>
          </div>
          <div className="oja-slider-row">
            <input
              type="range"
              min={1}
              max={max}
              step={1}
              aria-label="Advance amount in USDC"
              value={Math.max(1, Math.min(amount || 1, max))}
              onChange={(e) => field.setValue(Number(e.target.value))}
            />
          </div>
          <p className="oja-muted oja-tiny">
            Cap {max} USDC · fee, risk, and track update here
          </p>
        </div>

        <div className="oja-meters" aria-live="polite">
          <div className="oja-kpi">
            <p className="oja-label">Fee · 5%</p>
            <p className="oja-kpi-value">{sim.fee}</p>
            <p className="oja-kpi-hint">USDC</p>
          </div>
          <div className="oja-kpi">
            <p className="oja-label">Total due</p>
            <p className="oja-kpi-value">{sim.totalDue}</p>
            <p className="oja-kpi-hint">USDC</p>
          </div>
          <div className="oja-kpi">
            <p className="oja-label">Sales to clear</p>
            <p className="oja-kpi-value">~{sim.estimatedSalesToClear}</p>
            <p className="oja-kpi-hint">at {sim.repayPercent}%</p>
          </div>
        </div>

        <div className={`oja-risk is-${sim.risk}`}>
          <span>{sim.risk}</span>
          <span>{sim.riskLabel}</span>
        </div>

        <button
          type="button"
          className="oja-btn oja-btn-primary"
          disabled={!canRequest}
          onClick={() =>
            trigger(`Request ${sim.amount} USDC`, undefined, {
              steps: [
                {
                  type: "custom_action",
                  name: "RequestAdvance",
                  params: { amount: sim.amount },
                },
              ],
            } as never)
          }
        >
          Request {sim.amount} USDC
        </button>

        <div className="oja-timeline">
          <p className="oja-label">Repayment from later sales</p>
          <ol className="oja-track">
            {steps.map((step) => (
              <li key={step.saleIndex}>
                <span className="oja-track-dot" />
                <span className="oja-track-pay">{step.payment}</span>
                <span className="oja-track-left">{step.remaining} left</span>
              </li>
            ))}
          </ol>
          {sim.steps.length > steps.length ? (
            <p className="oja-muted oja-tiny">+{sim.steps.length - steps.length} more sales</p>
          ) : null}
        </div>
      </section>
    );
  },
});

const LenderNote = defineComponent({
  name: "LenderNote",
  description: "Lender memo on the left, nested VerifyStrip digit audit on the right.",
  props: z.object({
    body: z.string(),
    checks: VerifyStrip.ref,
  }),
  component: ({ props, renderNode }) => (
    <article className="oja-card oja-note">
      <div>
        <p className="oja-label">Lender note</p>
        <p className="oja-note-body">{props.body}</p>
      </div>
      {renderNode(props.checks)}
    </article>
  ),
});

const CheatItem = defineComponent({
  name: "CheatItem",
  description: "One failed cheat attempt. result should read as Blocked.",
  props: z.object({
    attempt: z.string(),
    result: z.string(),
    detail: z.string(),
  }),
  component: ({ props }) => (
    <article className="oja-cheat-item">
      <span className="oja-blocked">{props.result}</span>
      <strong>{props.attempt}</strong>
      <p>{props.detail}</p>
    </article>
  ),
});

const CheatPanel = defineComponent({
  name: "CheatPanel",
  description: "Three-up trust grid. Each item is a cheat the rules refuse.",
  props: z.object({
    headline: z.string().optional(),
    items: z.array(CheatItem.ref),
  }),
  component: ({ props, renderNode }) => (
    <section className="oja-cheat">
      <h2>{props.headline ?? "Your record is only worth something if it cannot be faked."}</h2>
      <div className="oja-cheat-list">{renderNode(props.items)}</div>
    </section>
  ),
});

const DeskButton = defineComponent({
  name: "DeskButton",
  description:
    "Action. primary for the page CTA, secondary inside a SectionHead, ghost for back. Wire @MarkPaid, @PrepareAdvance, @ToAssistant, or other library actions.",
  props: z.object({
    label: z.string(),
    variant: z.enum(["primary", "secondary", "ghost"]).optional(),
    action: action().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    return (
      <button
        type="button"
        className={`oja-btn oja-btn-${props.variant ?? "primary"}`}
        onClick={() => trigger(props.label, undefined, props.action)}
      >
        {props.label}
      </button>
    );
  },
});

const ActionBar = defineComponent({
  name: "ActionBar",
  description:
    "Page-level action row. Place it immediately after ScreenFrame so the primary CTA sits on the header, opposite the title.",
  props: z.object({
    buttons: z.array(DeskButton.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-actions">{renderNode(props.buttons)}</div>
  ),
});

const SectionHead = defineComponent({
  name: "SectionHead",
  description:
    "In-canvas section header: title on the left, optional DeskButton on the right. The button is a component reference, never a plain string.",
  props: z.object({
    title: z.string(),
    action: z.optional(DeskButton.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-section-head">
      <h2>{props.title}</h2>
      {props.action ? renderNode(props.action) : null}
    </div>
  ),
});

const ScreenFrame = defineComponent({
  name: "ScreenFrame",
  description:
    "Screen header: mono eyebrow, display title, one-sentence lede, optional StatusChips inline with the sentence. Use once, as the first DeskShell child.",
  props: z.object({
    eyebrow: z.string(),
    title: z.string(),
    lede: z.string(),
    chips: z.array(StatusChip.ref).optional(),
  }),
  component: ({ props, renderNode }) => (
    <header className="oja-frame">
      <p className="oja-kicker">{props.eyebrow}</p>
      <h1>{props.title}</h1>
      <div className="oja-lede">
        <span>{props.lede}</span>
        {props.chips && props.chips.length > 0 ? renderNode(props.chips) : null}
      </div>
    </header>
  ),
});

const Callout = defineComponent({
  name: "Callout",
  description: "Short note. tone is warn, ok, or info.",
  props: z.object({
    tone: z.enum(["warn", "ok", "info"]),
    text: z.string(),
  }),
  component: ({ props }) => (
    <div className={`oja-callout is-${props.tone}`}>{props.text}</div>
  ),
});

const SectionTitle = defineComponent({
  name: "SectionTitle",
  description: "Legacy screen heading. Prefer ScreenFrame on new screens.",
  props: z.object({
    eyebrow: z.string().optional(),
    title: z.string(),
    subtitle: z.string().optional(),
  }),
  component: ({ props }) => (
    <header className="oja-frame">
      {props.eyebrow ? <p className="oja-kicker">{props.eyebrow}</p> : null}
      <h1>{props.title}</h1>
      {props.subtitle ? (
        <div className="oja-lede">
          <span>{props.subtitle}</span>
        </div>
      ) : null}
    </header>
  ),
});

const colChild = z.union([
  SectionTitle.ref,
  SectionHead.ref,
  ScoreHero.ref,
  StatBand.ref,
  KpiRow.ref,
  SalesSpark.ref,
  NeedList.ref,
  InvoicePanel.ref,
  AdvanceControls.ref,
  LenderNote.ref,
  CheatPanel.ref,
  ActionBar.ref,
  Callout.ref,
  VerifyStrip.ref,
]);

const DeskCol = defineComponent({
  name: "DeskCol",
  description:
    "Column inside DeskGrid. main holds the score, chart, or invoice. side holds eligibility, audit, or repayment figures. full spans both.",
  props: z.object({
    span: z.enum(["main", "side", "full"]).optional(),
    children: z.array(colChild),
  }),
  component: ({ props, renderNode }) => (
    <div className={`oja-col oja-col-${props.span ?? "main"}`}>
      {renderNode(props.children)}
    </div>
  ),
});

const DeskGrid = defineComponent({
  name: "DeskGrid",
  description:
    "Two-column body. Main column is the wider one. Put the primary instrument there and the checklist or audit in side.",
  props: z.object({
    columns: z.array(DeskCol.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-grid">{renderNode(props.columns)}</div>
  ),
});

const shellChild = z.union([
  ScreenFrame.ref,
  SectionTitle.ref,
  SectionHead.ref,
  DeskGrid.ref,
  ScoreHero.ref,
  StatBand.ref,
  KpiRow.ref,
  SalesSpark.ref,
  NeedList.ref,
  InvoicePanel.ref,
  AdvanceControls.ref,
  LenderNote.ref,
  CheatPanel.ref,
  ActionBar.ref,
  Callout.ref,
  VerifyStrip.ref,
]);

const DeskShell = defineComponent({
  name: "DeskShell",
  description:
    "Root of every screen. Order: ScreenFrame, ActionBar, then StatBand and/or DeskGrid. Never wrap this in Markdown.",
  props: z.object({
    children: z.array(shellChild),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-desk">{renderNode(props.children)}</div>
  ),
});

export const markPaid = defineAction({
  name: "MarkPaid",
  description: "Mark the staged invoice as paid and append it to the shop record.",
  params: z.object({}),
});

export const requestAdvance = defineAction({
  name: "RequestAdvance",
  description: "Open confirm for the amount currently on the slider.",
  params: z.object({
    amount: z.number(),
  }),
});

export const prepareAdvance = defineAction({
  name: "PrepareAdvance",
  description: "Prepare an advance packet for the given amount.",
  params: z.object({
    amount: z.number(),
  }),
});

export const showCheat = defineAction({
  name: "ShowCheat",
  description: "Open the try-to-cheat screen.",
  params: z.object({}),
});

export const library = createLibrary({
  id: "ojadesk",
  root: "DeskShell",
  components: [
    DeskShell,
    DeskGrid,
    DeskCol,
    ScreenFrame,
    SectionHead,
    SectionTitle,
    StatusChip,
    ScoreHero,
    StatBand,
    Kpi,
    KpiRow,
    SalesSpark,
    NeedList,
    CheckItem,
    VerifyStrip,
    InvoiceLine,
    InvoicePanel,
    AdvanceControls,
    LenderNote,
    CheatItem,
    CheatPanel,
    DeskButton,
    ActionBar,
    Callout,
  ],
  actions: [markPaid, requestAdvance, prepareAdvance, showCheat],
  componentGroups: [
    {
      name: "Layout",
      components: [
        "DeskShell",
        "ScreenFrame",
        "SectionHead",
        "StatusChip",
        "DeskGrid",
        "DeskCol",
        "SectionTitle",
        "StatBand",
        "ActionBar",
        "DeskButton",
        "Callout",
      ],
      notes: [
        "- root = DeskShell([frame, actions, band, grid]) — ScreenFrame then ActionBar so the CTA sits on the title row.",
        "- ScreenFrame(eyebrow, title, lede, [StatusChip, ...]).",
        "- SectionHead(title) or SectionHead(title, deskButton). The second argument is a DeskButton, never a string.",
        "- DeskGrid is two columns: DeskCol(\"main\", [...]) and DeskCol(\"side\", [...]).",
        "- Credit desk main: ScoreHero, SectionHead, SalesSpark. Side: SectionHead, NeedList, Callout.",
      ],
    },
    {
      name: "Credit",
      components: ["ScoreHero", "StatBand", "Kpi", "KpiRow", "SalesSpark", "NeedList", "AdvanceControls"],
      notes: [
        "- Every number comes from tool results or the shop JSON. Never invent a score, cap, fee, or volume.",
        "- Kpi(label, value, hint).",
        "- AdvanceControls(maxAdvance, amount, avgSale). The slider recomputes fee, risk, and repayment locally.",
      ],
    },
    {
      name: "SaleTrust",
      components: [
        "InvoicePanel",
        "InvoiceLine",
        "VerifyStrip",
        "CheckItem",
        "LenderNote",
        "CheatPanel",
        "CheatItem",
      ],
      notes: [
        "- Sale, advance, and confirm screens must include VerifyStrip.",
        "- InvoicePanel and LenderNote take the strip as their last argument.",
        "- Mark paid is @MarkPaid(). Prepare is @PrepareAdvance(amount).",
      ],
    },
  ],
});

export { library as ojadeskLibrary };
