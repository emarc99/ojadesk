#!/usr/bin/env node
/**
 * Exhaustive invariant check over computeShopCredit + simulateAdvance.
 * Runs the real TypeScript via tsx register / dynamic import of compiled logic
 * by spawning `npx tsx` evaluation — here we re-implement the oracle against
 * the exported functions by importing through tsx.
 *
 * Usage (from repo root):
 *   npx tsx .cursor/skills/verify-credit-engine/scripts/check-invariants.ts
 *
 * This .mjs wrapper exists only as a pointer; the real checker is the .ts file.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ts = path.join(here, "check-invariants.ts");
const r = spawnSync("npx", ["tsx", ts, ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  cwd: path.resolve(here, "../../.."),
});
process.exit(r.status ?? 1);
