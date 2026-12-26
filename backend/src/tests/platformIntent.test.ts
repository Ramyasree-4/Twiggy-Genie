import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';

test('fresh searches discard old city and price while menu and selected-dish followups retain context', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const run = (text: string) => executeNaturalLanguageCommand(text, 'demo', user.id, 'platform-intents');
  await run('Find vegetarian food in Hyderabad under ₹200');
  const fresh = await run('Find chicken noodles');
  const search = fresh.toolTraces.find(t => t.tool === 'search_dishes');
  assert.ok(search);
  assert.equal(search.arguments.city, 'Bengaluru');
  assert.equal(search.arguments.max_price, undefined);
  assert.equal(search.arguments.diet, 'nonveg');
  const menu = await run('Show menu for R001');
  assert.equal(menu.toolTraces[0]?.tool, 'get_menu');
  const sameMenu = await run('Show menu for this restaurant');
  assert.equal(sameMenu.toolTraces[0]?.tool, 'get_menu');
  assert.equal(sameMenu.toolTraces[0]?.arguments.restaurant_id, 'R001');
  await run('Select D0003');
  const add = await run('Add two of those');
  assert.deepEqual(add.toolTraces.map(t => t.tool), ['add_to_cart']);
  assert.equal(add.toolTraces[0].arguments.dish_id, 'D0003');
  assert.equal(add.cart.items[0].quantity, 2);
  const change = await run('I want to change the quantity');
  assert.equal(change.askedClarifyingQuestion, true);
  assert.deepEqual(change.toolTraces, []);
  const view = await run('Show my cart');
  assert.deepEqual(view.toolTraces.map(t => t.tool), ['view_cart']);
  const preview = await run('Preview my order');
  assert.deepEqual(preview.toolTraces.map(t => t.tool), ['preview_order']);
});

test('everyday food requests work locally without provider credentials', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 2000 });
  for (const text of ["I'm hungry. Suggest something light.", 'I want chicken noodles', 'Show me some snacks']) {
    const result = await executeNaturalLanguageCommand(text, 'openai', user.id, 'local-food');
    assert.equal(result.providerUsed, 'demo', text);
    assert.equal(result.providerError, undefined, text);
    assert.deepEqual(result.toolTraces.map(t => t.tool), ['search_dishes'], text);
    if (text.includes('chicken noodles')) assert.equal(result.toolTraces[0].arguments.query, 'chicken noodle');
  }
});
