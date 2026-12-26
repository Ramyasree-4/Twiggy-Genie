import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';

const request = "I'm hungry and want something light for dinner. Suggest 3 vegetarian options under ₹250 in Hyderabad.";

test('light vegetarian dinner options are searched locally with the requested filters', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const result = await executeNaturalLanguageCommand(request, 'openai', user.id, `light-${user.id}`);
  assert.equal(result.providerUsed, 'demo');
  assert.equal(result.providerError, undefined);
  assert.deepEqual(result.toolTraces.map((trace) => trace.tool), ['search_dishes']);
  const trace = result.toolTraces[0];
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(trace.arguments.max_price, 250);
  assert.equal(trace.arguments.limit, 3);
  const dishes = (trace.result as { dishes: Array<{
    name: string; price: number; veg_type: string; restaurant_name: string; city: string;
  }> }).dishes;
  assert.equal(dishes.length, 3);
  for (const dish of dishes) {
    assert.equal(dish.city, 'Hyderabad');
    assert.equal(dish.veg_type, 'veg');
    assert.ok(dish.price < 250);
    assert.ok(result.reply.includes(dish.name));
    assert.ok(result.reply.includes(dish.restaurant_name));
    assert.ok(result.reply.includes(String(dish.price)));
  }
  assert.doesNotMatch(result.reply, /configure.*(?:api|key)/i);
  assert.equal(result.cart.itemCount, 0);
});

test('food option discovery preserves saved allergy and budget restrictions', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: ['peanut'], city: 'Hyderabad', budget: 150 });
  const result = await executeNaturalLanguageCommand(request, 'demo', user.id, `light-allergy-${user.id}`);
  assert.deepEqual(result.toolTraces.map((trace) => trace.tool), ['search_dishes']);
  const trace = result.toolTraces[0];
  assert.ok(Number(trace.arguments.max_price) <= 150);
  assert.ok((trace.arguments.exclude_allergens as string[]).includes('peanut'));
  assert.equal((trace.result as { dishes: unknown[] }).dishes.length, 0);
});
