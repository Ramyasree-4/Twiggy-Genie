import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { getOrders } from '../services/orderService.js';
import { store } from '../store/state.js';

const cases = [
  ["I'm hungry. Show me 3 good restaurants in Hyderabad where I can order vegetarian food.", 'search_restaurants'],
  ['Show 3 vegetarian restaurants in Hyderabad where I can add dishes to my cart', 'search_restaurants'],
  ['Recommend 3 restaurants in Hyderabad for vegetarian food to order', 'search_restaurants'],
  ['Find 3 vegetarian dishes to order in Hyderabad', 'search_dishes'],
  ['Suggest 3 vegetarian food options in Hyderabad that I can order', 'search_dishes'],
  ['Show me 3 restaurants in Hyderabad where I can preview an order', 'search_restaurants'],
  ['Find 3 restaurants in Hyderabad where I can clear my cart', 'search_restaurants'],
  ['Help me choose 3 good vegetarian restaurants in Hyderabad to order from', 'search_restaurants'],
  ['Show me 3 vegetarian restaurants in Hyderabad where I can browse and order food', 'search_restaurants'],
  ['Show 3 restaurants in Hyderabad where I can add items and preview an order', 'search_restaurants'],
] as const;

for (const [input, expectedTool] of cases) {
  test('read-only discovery: ' + input, async () => {
    const { user } = createEvalUser({ city: 'Hyderabad', diet: 'nonveg', allergens: [], budget: 2000 });
    setDishQuantity('D0076', 2, user.id);
    const session = 'discovery';
    const key = user.id + ':' + session;
    // Simulate stale context from an earlier selection and an outstanding preview.
    store.sessionActiveRestaurant.set(key, 'R004');
    store.sessionSelectedDish.set(key, 'D0076');
    const preview = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, session);
    assert.ok(preview.confirmationId);
    const before = structuredClone(getCartSummary(user.id));
    const result = await executeNaturalLanguageCommand(input, 'auto', user.id, session);
    assert.deepEqual(result.toolTraces.map(t => t.tool), [expectedTool]);
    assert.deepEqual(getCartSummary(user.id), before);
    assert.deepEqual(result.cart, before);
    assert.equal(getOrders(user.id).length, 0);
    assert.equal(result.requiresOrderConfirmation, undefined);
    if (expectedTool === 'search_restaurants') {
      const trace = result.toolTraces[0];
      assert.equal(trace.arguments.city, 'Hyderabad');
      if (/vegetarian/i.test(input)) assert.equal(trace.arguments.diet, 'veg');
      assert.equal(trace.arguments.limit, 3);
      const restaurants = (trace.result as { restaurants: Array<{ city: string; rating: number }> }).restaurants;
      assert.equal(restaurants.length, 3);
      assert.ok(restaurants.every(r => r.city === 'Hyderabad'));
      if (/good/i.test(input)) {
        assert.ok(restaurants.every((r, index) => index === 0 || restaurants[index - 1].rating >= r.rating));
      }
    }
  });
}

test('a recommendation does not select a dish for a subsequent add', async () => {
  const { user } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  const search = await executeNaturalLanguageCommand('Suggest 3 vegetarian dishes in Hyderabad', 'demo', user.id, 'fresh');
  assert.deepEqual(search.toolTraces.map(t => t.tool), ['search_dishes']);
  const add = await executeNaturalLanguageCommand('Add two', 'demo', user.id, 'fresh');
  assert.deepEqual(add.toolTraces, []);
  assert.equal(getCartSummary(user.id).itemCount, 0);
  assert.ok(add.askedClarifyingQuestion);
});

test('a new restaurant recommendation clears an old dish selection', async () => {
  const { user } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  const key = user.id + ':stale';
  store.sessionSelectedDish.set(key, 'D0076');
  store.sessionActiveRestaurant.set(key, 'R004');
  const result = await executeNaturalLanguageCommand(
    'Help me choose 3 vegetarian restaurants in Hyderabad', 'demo', user.id, 'stale'
  );
  assert.deepEqual(result.toolTraces.map(t => t.tool), ['search_restaurants']);
  assert.equal(store.sessionSelectedDish.has(key), false);
  const add = await executeNaturalLanguageCommand('Add two', 'demo', user.id, 'stale');
  assert.deepEqual(add.toolTraces, []);
  assert.equal(getCartSummary(user.id).itemCount, 0);
});
