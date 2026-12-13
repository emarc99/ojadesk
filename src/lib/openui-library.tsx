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
import { z } from "zod/v4";

import { simulateAdvance, type AdvanceSimulation } from "./credit-engine";

const CheckItem = defineComponent({
  name: "CheckItem",
  description: "One verification or need row with ok flag and label.",
  props: z.object({
    ok: z.boolean(),
    label: z.string(),
  }),
  component: ({ props }) => (
    <li className={`oja-check ${props.ok ? "is-ok" : "is-bad"}`}>
      <span aria-hidden>{props.ok ? "✓" : "!"}</span>
      <span>{props.label}</span>
    </li>
  ),
});

const VerifyStrip = defineComponent({
  name: "VerifyStrip",
  description: "Trust strip listing code checks under AI output. Always include on money screens.",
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

const ScoreHero = defineComponent({
  name: "ScoreHero",
  description: "Giant credit score out of 100 with optional tier subtitle.",
  props: z.object({
    score: z.number(),
    subtitle: z.string().optional(),
  }),
  component: ({ props }) => (
    <div className="oja-score">
      <p className="oja-label">Credit score</p>
      <div className="oja-score-row">
        <span className="oja-score-num">{Math.round(props.score)}</span>
        <span className="oja-muted">/ 100</span>
      </div>
      <div className="oja-score-bar">
        <div style={{ width: `${Math.min(100, Math.max(0, props.score))}%` }} />
      </div>
      {props.subtitle ? <p className="oja-muted oja-tight">{props.subtitle}</p> : null}
    </div>
  ),
});

const Kpi = defineComponent({
  name: "Kpi",
  description: "Single KPI tile: label and preformatted value string.",
  props: z.object({
    label: z.string(),
    value: z.string(),
  }),
  component: ({ props }) => (
    <div className="oja-kpi">
      <p className="oja-label">{props.label}</p>
      <p className="oja-kpi-value">{props.value}</p>
    </div>
  ),
});

const KpiRow = defineComponent({
  name: "KpiRow",
  description: "Row of KPI tiles for sales, customers, volume, days.",
  props: z.object({
    items: z.array(Kpi.ref),
  }),
  component: ({ props, renderNode }) => <div className="oja-kpi-row">{renderNode(props.items)}</div>,
});

const SalesSpark = defineComponent({
  name: "SalesSpark",
  description: "Simple bar sparkline of recent daily USDC volume. Pass parallel day labels and volumes.",
  props: z.object({
    title: z.string().optional(),
    days: z.array(z.string()),
    volumes: z.array(z.number()),
  }),
  component: ({ props }) => {
    const max = Math.max(...props.volumes, 1);
    return (
      <div className="oja-spark">
        <p className="oja-label">{props.title ?? "Sales volume"}</p>
        <div className="oja-spark-bars">
          {props.volumes.map((v, i) => (
            <div key={`${props.days[i]}-${i}`} className="oja-spark-col" title={`${props.days[i]}: $${v}`}>
              <div className="oja-spark-bar" style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />
            </div>
          ))}
        </div>
      </div>
    );
  },
});

const NeedList = defineComponent({
  name: "NeedList",
  description: "Eligibility checklist before an advance.",
  props: z.object({
    title: z.string().optional(),
    items: z.array(CheckItem.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-needs">
      <p className="oja-label">{props.title ?? "What you still need"}</p>
      <ul>{renderNode(props.items)}</ul>
    </div>
  ),
});

const InvoiceLine = defineComponent({
  name: "InvoiceLine",
  description: "One invoice line: qty, item, and formatted amount.",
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
  description: "Sale invoice with lines, total, and nested VerifyStrip.",
  props: z.object({
    title: z.string(),
    total: z.string(),
    lines: z.array(InvoiceLine.ref),
    checks: VerifyStrip.ref,
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-card oja-invoice">
      <p className="oja-label">Invoice</p>
      <h2>{props.title}</h2>
      <div className="oja-invoice-lines">{renderNode(props.lines)}</div>
      <div className="oja-invoice-total">
        <span>Total</span>
        <strong>{props.total}</strong>
      </div>
      {renderNode(props.checks)}
    </div>
  ),
});

const AdvanceControls = defineComponent({
  name: "AdvanceControls",
  description:
    "Interactive advance simulator. maxAdvance and suggested amount are numbers from the credit engine. Slider updates fee/risk locally with no model call.",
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
    const sim: AdvanceSimulation = simulateAdvance(
      amount,
      max,
      props.avgSale ?? 12,
    );
    const canRequest = max > 0 && sim.withinCap;

    return (
      <div className="oja-card oja-advance">
        <p className="oja-label">Advance simulator</p>
        <h2>Simulate working capital</h2>
        <p className="oja-muted">
          Cap {max} USDC · drag to update — numbers from code, not the model
        </p>
        {max <= 0 ? (
          <p className="oja-warn">Not eligible for an advance yet — finish the Need list first.</p>
        ) : (
          <>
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
              <strong>{sim.amount} USDC</strong>
            </div>
            <div className="oja-kpi-row">
              <div className="oja-kpi">
                <p className="oja-label">Fee (5%)</p>
                <p className="oja-kpi-value">{sim.fee} USDC</p>
              </div>
              <div className="oja-kpi">
                <p className="oja-label">Total due</p>
                <p className="oja-kpi-value">{sim.totalDue} USDC</p>
              </div>
              <div className="oja-kpi">
                <p className="oja-label">Sales to clear</p>
                <p className="oja-kpi-value">~{sim.estimatedSalesToClear}</p>
              </div>
            </div>
            <div className={`oja-risk is-${sim.risk}`}>
              <span>{sim.risk.toUpperCase()}</span>
              <span>{sim.riskLabel}</span>
            </div>
            {!sim.withinCap ? (
              <p className="oja-warn">Above your max advance — request will be blocked.</p>
            ) : null}
            <div className="oja-timeline">
              <p className="oja-label">Repayment from sales ({sim.repayPercent}% each)</p>
              <ol>
                {sim.steps.slice(0, 6).map((step) => (
                  <li key={step.saleIndex}>
                    Sale {step.saleIndex}: pay {step.payment} → {step.remaining} left
                  </li>
                ))}
                {sim.steps.length > 6 ? <li>…</li> : null}
              </ol>
            </div>
            <button
              type="button"
              className="oja-btn oja-btn-primary"
              disabled={!canRequest}
              onClick={() =>
                trigger(`Request ${sim.amount} USDC`, undefined, {
                  type: "RequestAdvance",
                  params: { amount: sim.amount },
                } as never)
              }
            >
              Request {sim.amount} USDC
            </button>
          </>
        )}
      </div>
    );
  },
});

const LenderNote = defineComponent({
  name: "LenderNote",
  description: "Warm lender memo with nested VerifyStrip for digit audit.",
  props: z.object({
    body: z.string(),
    checks: VerifyStrip.ref,
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-card oja-note">
      <p className="oja-label">AI note, checked by code</p>
      <p className="oja-note-body">{props.body}</p>
      {renderNode(props.checks)}
    </div>
  ),
});

const CheatItem = defineComponent({
  name: "CheatItem",
  description: "One failed cheat attempt showing Blocked result.",
  props: z.object({
    attempt: z.string(),
    result: z.string(),
    detail: z.string(),
  }),
  component: ({ props }) => (
    <div className="oja-cheat-item">
      <div>
        <strong>{props.attempt}</strong>
        <p className="oja-muted">{props.detail}</p>
      </div>
      <span className="oja-blocked">{props.result}</span>
    </div>
  ),
});

const CheatPanel = defineComponent({
  name: "CheatPanel",
  description: "Try-to-cheat trust theater with canned Blocked results.",
  props: z.object({
    headline: z.string().optional(),
    items: z.array(CheatItem.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-card oja-cheat">
      <p className="oja-label">Try to cheat</p>
      <h2>{props.headline ?? "Your record is only worth something if it can’t be faked."}</h2>
      <div className="oja-cheat-list">{renderNode(props.items)}</div>
    </div>
  ),
});

const DeskButton = defineComponent({
  name: "DeskButton",
  description: "Primary or secondary action button for screen transitions.",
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
  description: "Row of DeskButtons for the next product step.",
  props: z.object({
    buttons: z.array(DeskButton.ref),
  }),
  component: ({ props, renderNode }) => (
    <div className="oja-actions">{renderNode(props.buttons)}</div>
  ),
});

const Callout = defineComponent({
  name: "Callout",
  description: "Warning or success banner.",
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
  description: "Screen heading with optional eyebrow.",
  props: z.object({
    eyebrow: z.string().optional(),
    title: z.string(),
    subtitle: z.string().optional(),
  }),
  component: ({ props }) => (
    <header className="oja-section">
      {props.eyebrow ? <p className="oja-label">{props.eyebrow}</p> : null}
      <h1>{props.title}</h1>
      {props.subtitle ? <p className="oja-muted">{props.subtitle}</p> : null}
    </header>
  ),
});

const child = z.union([
  SectionTitle.ref,
  ScoreHero.ref,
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
  description: "Root full-screen merchant desk. Always start with DeskShell.",
  props: z.object({
    children: z.array(child),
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
  description: "Confirm an advance using the slider amount currently on screen.",
  params: z.object({
    amount: z.number(),
  }),
});

export const prepareAdvance = defineAction({
  name: "PrepareAdvance",
  description: "Prepare an advance request (demo toast / confirm).",
  params: z.object({
    amount: z.number(),
  }),
});

export const showCheat = defineAction({
  name: "ShowCheat",
  description: "Reveal the try-to-cheat panel results.",
  params: z.object({}),
});

export const library = createLibrary({
  id: "ojadesk",
  root: "DeskShell",
  components: [
    DeskShell,
    SectionTitle,
    ScoreHero,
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
      components: ["DeskShell", "SectionTitle", "ActionBar", "DeskButton", "Callout"],
      notes: [
        "- Always set root = DeskShell([...]).",
        "- Put ActionBar last with @ToAssistant for the next screen.",
      ],
    },
    {
      name: "Credit",
      components: ["ScoreHero", "Kpi", "KpiRow", "SalesSpark", "NeedList", "AdvanceControls"],
      notes: [
        "- Numbers must come from tool results / provided shop JSON — never invent amounts.",
        "- AdvanceControls updates locally when the slider moves; pass maxAdvance from credit engine.",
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
        "- Every money surface must include VerifyStrip.",
        "- CheatPanel only on confirm / trust screens.",
      ],
    },
  ],
});

export { library as ojadeskLibrary };
