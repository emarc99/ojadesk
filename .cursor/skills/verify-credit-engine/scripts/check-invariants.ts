/**
 * Formal-style exhaustive check of credit-engine money invariants.
 * Property (plain words): a shop is advance-eligible only when it has enough
 * sales and unique customers, no linked wallets, and no open advance; when
 * eligible the max advance is exactly min(ladder step, 30% of volume), else 0;
 * simulateAdvance fee is 5% and repayment clears to zero inside the cap.
 *
 * Harm if broken: a merchant is offered capital they should not get, or denied
 * capital they earned, or quoted a wrong fee / clearance.
 *
 * Usage (repo root):
 *   npx tsx .cursor/skills/verify-credit-engine/scripts/check-invariants.ts
 *   npx tsx .cursor/skills/verify-credit-engine/scripts/check-invariants.ts --expect-fail
 */
import assert from "node:assert/strict";

import {
  CREDIT_LADDER,
  FEE_BPS,
  MAX_ADVANCE_SHARE,
  MIN_PAYERS,
  MIN_SALES,
  computeShopCredit,
  round2,
  simulateAdvance,
  type SaleReceipt,
  type ShopInput,
} from "../../../../src/lib/credit-engine.ts";

const expectFail = process.argv.includes("--expect-fail");

function salesFixture(
  count: number,
  uniquePayers: number,
  unit = 10,
): SaleReceipt[] {
  const payers = Math.max(1, uniquePayers);
  const out: SaleReceipt[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: `s${i}`,
      item: "Goods",
      amountUsdc: unit,
      payer: `cust_${i % payers}`,
      ts: Date.UTC(2026, 11, 1) + i * 86_400_000,
    });
  }
  return out;
}

function expectedEligible(shop: ShopInput): boolean {
  const payers = new Set(shop.sales.map((s) => s.payer)).size;
  return (
    shop.sales.length >= MIN_SALES &&
    payers >= MIN_PAYERS &&
    !shop.hasOpenAdvance &&
    (shop.linkedPayers?.length ?? 0) === 0
  );
}

function expectedMax(shop: ShopInput): number {
  if (!expectedEligible(shop)) return 0;
  const volume = round2(shop.sales.reduce((s, x) => s + x.amountUsdc, 0));
  const ladderCap =
    CREDIT_LADDER[Math.min(shop.completedAdvances, CREDIT_LADDER.length - 1)] ??
    CREDIT_LADDER[CREDIT_LADDER.length - 1];
  const volumeCap = round2(volume * MAX_ADVANCE_SHARE);
  return Math.min(ladderCap, volumeCap);
}

type Finding = { caseId: string; message: string };

function checkShop(shop: ShopInput, caseId: string, findings: Finding[]) {
  const credit = computeShopCredit(shop);
  const wantEligible = expectedEligible(shop);
  const wantMax = expectedMax(shop);

  if (credit.eligible !== wantEligible) {
    findings.push({
      caseId,
      message: `eligible=${credit.eligible} want=${wantEligible}`,
    });
  }
  if (credit.maxAdvance !== wantMax) {
    findings.push({
      caseId,
      message: `maxAdvance=${credit.maxAdvance} want=${wantMax}`,
    });
  }
  if (!credit.eligible && credit.maxAdvance !== 0) {
    findings.push({
      caseId,
      message: `ineligible shop offered maxAdvance=${credit.maxAdvance}`,
    });
  }

  // simulateAdvance oracle for amounts around the cap
  for (const amount of [0, wantMax * 0.5, wantMax, wantMax + 1, 100]) {
    if (!Number.isFinite(amount)) continue;
    const sim = simulateAdvance(round2(amount), credit.maxAdvance, 10);
    const feeWant = round2((sim.amount * FEE_BPS) / 10_000);
    const dueWant = round2(sim.amount + feeWant);
    const withinWant = sim.amount > 0 && sim.amount <= credit.maxAdvance + 1e-9;

    if (sim.fee !== feeWant) {
      findings.push({
        caseId: `${caseId}/amt=${amount}`,
        message: `fee=${sim.fee} want=${feeWant}`,
      });
    }
    if (sim.totalDue !== dueWant) {
      findings.push({
        caseId: `${caseId}/amt=${amount}`,
        message: `totalDue=${sim.totalDue} want=${dueWant}`,
      });
    }
    if (sim.withinCap !== withinWant) {
      findings.push({
        caseId: `${caseId}/amt=${amount}`,
        message: `withinCap=${sim.withinCap} want=${withinWant}`,
      });
    }
    // Engine caps the estimate at 40 sales. Only demand full clearance when
    // the loop finished early (estimatedSalesToClear < 40).
    if (
      sim.amount > 0 &&
      sim.withinCap &&
      sim.estimatedSalesToClear < 40 &&
      sim.steps.length > 0
    ) {
      const last = sim.steps.at(-1)!;
      if (last.remaining !== 0) {
        findings.push({
          caseId: `${caseId}/amt=${amount}`,
          message: `repayment did not clear; remaining=${last.remaining}`,
        });
      }
    }
  }
}

function run(): Finding[] {
  const findings: Finding[] = [];
  const saleCounts = [0, 2, 4, 5, 8, 12];
  const payerCounts = [1, 2, 3, 5];
  const completed = [0, 1, 2, 3, 4];
  const units = [5, 10, 20];

  for (const sales of saleCounts) {
    for (const payers of payerCounts) {
      for (const done of completed) {
        for (const unit of units) {
          for (const linked of [false, true]) {
            for (const open of [false, true]) {
              const shop: ShopInput = {
                id: `case`,
                name: "Invariant Shop",
                sales: salesFixture(sales, payers, unit),
                completedAdvances: done,
                linkedPayers: linked ? ["cust_self"] : [],
                hasOpenAdvance: open,
              };
              const caseId = `s=${sales},p=${payers},done=${done},u=${unit},linked=${linked},open=${open}`;
              checkShop(shop, caseId, findings);
            }
          }
        }
      }
    }
  }

  return findings;
}

const findings = run();

if (expectFail) {
  if (findings.length === 0) {
    console.error(
      "EXPECTED_FAIL but no findings — broken variant did not trip the oracle",
    );
    process.exit(2);
  }
  console.log(
    JSON.stringify(
      {
        ok: false,
        mode: "expect-fail",
        findings: findings.length,
        sample: findings.slice(0, 5),
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

if (findings.length) {
  console.error(
    JSON.stringify(
      { ok: false, findings: findings.length, sample: findings.slice(0, 12) },
      null,
      2,
    ),
  );
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      casesChecked:
        6 /*saleCounts*/ *
        4 /*payers*/ *
        5 /*completed*/ *
        3 /*units*/ *
        2 /*linked*/ *
        2 /*open*/,
      covered: [
        "src/lib/credit-engine.ts#computeShopCredit",
        "src/lib/credit-engine.ts#simulateAdvance",
      ],
      property:
        "eligible iff sales>=5 & uniquePayers>=3 & no linked & no open advance; maxAdvance=min(ladder,30% volume) or 0; fee=5%; in-cap repayment clears when estimate < 40 sales",
    },
    null,
    2,
  ),
);

assert.equal(findings.length, 0);
