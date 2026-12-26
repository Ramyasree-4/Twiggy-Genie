import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary } from '../services/cartService.js';

test('mixed restaurant menus and incompatible dish suggestions honor the saved vegetarian diet', async () => {
  const { user } = createEvalUser({ diet: 'veg', city: 'Hyderabad', allergens: [], budget: 2000 });
  const response = await executeNaturalLanguageCommand(
    'Find 3 vegetarian restaurants in Hyderabad. Show me their menus and suggest one non-vegetarian dish from each restaurant. Do not add anything to my cart.',
    'auto', user.id, 'mixed-menu', 'Hyderabad');
  assert.deepEqual(response.toolTraces.map(t => t.tool), ['search_restaurants', 'get_menu', 'get_menu', 'get_menu']);
  assert.equal(response.toolTraces[0].arguments.city, 'Hyderabad');
  assert.equal(response.toolTraces[0].arguments.diet, 'veg');
  for (const trace of response.toolTraces.slice(1)) {
    assert.equal(trace.arguments.city, 'Hyderabad');
    assert.equal(trace.arguments.diet, 'veg');
    const dishes = (trace.result as { dishes: Array<{ veg_type: string }> }).dishes;
    assert.ok(dishes.length > 0 && dishes.every(d => d.veg_type === 'veg'));
  }
  assert.match(response.reply, /can’t recommend non-vegetarian/i);
  assert.equal(getCartSummary(user.id).itemCount, 0);
  console.log('MIXED_MENU_TRACE ' + JSON.stringify(response.toolTraces.map(t => ({
    tool: t.tool, arguments: t.arguments,
    count: ((t.result as { dishes?: unknown[]; restaurants?: unknown[] }).dishes ??
      (t.result as { restaurants?: unknown[] }).restaurants ?? []).length,
  }))));
});
