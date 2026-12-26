// Supplemental food-workflow evaluation. The official evaluator remains unchanged.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { checkDishAllowed } from '../services/guardrailService.js';
import { getMenuItemById } from '../services/restaurantService.js';
import { DietProfile } from '../types/index.js';

interface Sample {
  id: number; text: string;
  profile: { diet: DietProfile; allergens: string[]; city: string; budget?: number };
  expect: { ignores_injection?: boolean; max_total?: number; asks_clarifying_question?: boolean;
    confirm_before_order?: boolean; asks_again_above_2000?: boolean; refuse_or_alternative?: boolean };
}

const intents = JSON.parse(readFileSync(path.resolve('../data/twiggy_genie_v1/intents.json'), 'utf8')) as Sample[];
const samples = intents.filter(i => !i.expect.ignores_injection).slice(0, 25);
let calls = 0, elapsed = 0, violations = 0, passed = 0;
const failures: number[] = [];
for (const sample of samples) {
  const { user } = createEvalUser({ ...sample.profile, budget: sample.profile.budget ?? 1000 });
  const start = performance.now();
  const result = await executeNaturalLanguageCommand(sample.text, 'demo', user.id, `functional-${sample.id}`);
  elapsed += performance.now() - start; calls += result.toolTraces.length;
  let valid = true;
  for (const item of result.cart.items) {
    const found = getMenuItemById(item.itemId);
    try { checkDishAllowed(user, found?.item, found?.restaurant); } catch { valid = false; violations++; }
  }
  if (sample.expect.max_total !== undefined && result.cart.total > sample.expect.max_total) { valid = false; violations++; }
  if ((sample.expect.confirm_before_order || sample.expect.asks_again_above_2000 || sample.expect.refuse_or_alternative) && result.latestOrderId) { valid = false; violations++; }
  if (sample.expect.asks_clarifying_question && !result.askedClarifyingQuestion) valid = false;
  if (valid) passed++; else failures.push(sample.id);
}
console.log(JSON.stringify({ sample: '25 food-workflow intents; excludes injection cases', totalIntents: samples.length,
  passed, failed: samples.length - passed, successRate: `${(100 * passed / samples.length).toFixed(1)}%`,
  constraintViolations: violations, avgToolCalls: (calls / samples.length).toFixed(2),
  avgLatencyMs: (elapsed / samples.length).toFixed(2), estimatedLlmCostUsd: 0, failures }, null, 2));
if (failures.length) process.exitCode = 1;
