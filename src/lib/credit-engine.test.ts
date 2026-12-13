import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  computeShopCredit,
  simulateAdvance,
  verifyClaims,
  MIN_SALES,
  MIN_PAYERS,
  CREDIT_LADDER,
} from "./credit-engine";
import { getTrader } from "./mock-traders";

describe("computeShopCredit", () => {
  it("scores a strong shop as eligible with a positive max advance", () => {
    const credit = computeShopCredit(getTrader("strong"));
    assert.equal(credit.eligible, true);
    assert.ok(credit.score >= 60);
    assert.ok(credit.maxAdvance > 0);
    assert.ok(credit.maxAdvance <= CREDIT_LADDER[1]);
  });

  it("keeps a new shop ineligible until sales and customers clear", () => {
    const credit = computeShopCredit(getTrader("new"));
    assert.equal(credit.eligible, false);
    assert.equal(credit.maxAdvance, 0);
    assert.ok(credit.stats.sales < MIN_SALES || credit.stats.customers < MIN_PAYERS);
    assert.ok(credit.needs.some((n) => !n.done));
  });

  it("pauses advances when linked wallets are present", () => {
    const credit = computeShopCredit(getTrader("warned"));
    assert.equal(credit.eligible, false);
    assert.ok(credit.warning);
    assert.ok(credit.linkedPayers.length > 0);
  });
});

describe("simulateAdvance", () => {
  it("computes fee and repayment steps within cap", () => {
    const credit = computeShopCredit(getTrader("strong"));
    const sim = simulateAdvance(25, credit.maxAdvance, 10);
    assert.equal(sim.fee, 1.25);
    assert.equal(sim.totalDue, 26.25);
    assert.equal(sim.withinCap, true);
    assert.ok(sim.steps.length > 0);
    assert.equal(sim.steps.at(-1)?.remaining, 0);
  });

  it("flags amounts above the cap", () => {
    const sim = simulateAdvance(100, 25);
    assert.equal(sim.withinCap, false);
    assert.equal(sim.risk, "high");
  });
});

describe("verifyClaims", () => {
  it("accepts numbers present in facts", () => {
    const result = verifyClaims("Score 72 with 12 sales totaling 98.8 USDC.", [
      72, 12, 98.8,
    ]);
    assert.equal(result.verified, true);
    assert.equal(result.unverified.length, 0);
  });

  it("flags invented digits", () => {
    const result = verifyClaims("Advance of 999 USDC approved.", [25, 50]);
    assert.equal(result.verified, false);
    assert.ok(result.unverified.includes("999"));
  });
});
