import assert from 'node:assert/strict';
import test from 'node:test';
import { RESTAURANTS } from '../data/dataset.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import {
  advanceOrderStatus,
  cancelOrder,
  placeOrderWithConfirmation,
  previewOrder,
} from '../services/orderService.js';

test('TEST A: Pizza search ("Find 3 vegetarian pizzas in Hyderabad. Do not add anything to my cart.")', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const res = await executeNaturalLanguageCommand(
    'Find 3 vegetarian pizzas in Hyderabad. Do not add anything to my cart.',
    'demo',
    user.id,
    'test-a-pizza'
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(trace.arguments.query, 'pizza');
  assert.equal(res.toolTraces.some((t) => t.tool === 'add_to_cart'), false);
  assert.equal(res.cart.items.length, 0);
  // Dataset has 0 pizzas; must NOT return biryani/dosa restaurants as pizza
  assert.match(res.reply, /0 found|no open restaurants.*pizza/i);
});

test('TEST B: Exact dish ID ("Add exactly 1 Veg Dum Biryani (Large), D2484, from Masala Point 100 (R100), Hyderabad, ₹228.")', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 300 });
  const res = await executeNaturalLanguageCommand(
    'Add exactly 1 Veg Dum Biryani (Large), D2484, from Masala Point 100 (R100), Hyderabad, ₹228.',
    'demo',
    user.id,
    'test-b-exact-id'
  );
  const addTrace = res.toolTraces.find((t) => t.tool === 'add_to_cart');
  assert.ok(addTrace);
  assert.deepEqual(addTrace.arguments, {
    dish_id: 'D2484',
    quantity: 1,
    replace_cart: false,
    restaurant_id: 'R100',
  });
  assert.equal(res.cart.items[0].itemId, 'D2484');
  assert.equal(res.cart.items[0].restaurantId, 'R100');
  assert.equal(res.cart.subtotal, 228);
});

test('TEST C: City synchronization (Bengaluru profile -> Hyderabad dish -> preview -> checkout city)', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 300 });
  const sid = 'test-c-city-sync';
  await executeNaturalLanguageCommand('Find vegetarian restaurants in Hyderabad under ₹300.', 'demo', user.id, sid);
  await executeNaturalLanguageCommand('Show menu for Masala Point 100', 'demo', user.id, sid);
  const addRes = await executeNaturalLanguageCommand('Add D2484 to my cart', 'demo', user.id, sid);
  assert.equal(addRes.cart.restaurantCity, 'Hyderabad');
  const prev = previewOrder(user.id, 300);
  assert.equal(prev.transaction_city, 'Hyderabad');
});

test('TEST D: City switching (Hyderabad then Bengaluru)', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Delhi', budget: 500 });
  const sid = 'test-d-city-switch';
  const t1 = await executeNaturalLanguageCommand('Find vegetarian restaurants in Hyderabad under ₹300.', 'demo', user.id, sid);
  assert.equal(t1.toolTraces[0].arguments.city, 'Hyderabad');
  const t2 = await executeNaturalLanguageCommand('Now search in Bengaluru.', 'demo', user.id, sid);
  assert.equal(t2.toolTraces[0].arguments.city, 'Bengaluru');
});

test('TEST E: Budget ("Find a vegetarian dish under ₹200 in Hyderabad.")', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 2000 });
  const res = await executeNaturalLanguageCommand(
    'Find a vegetarian dish under ₹200 in Hyderabad.',
    'demo',
    user.id,
    'test-e-budget'
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.max_price, 200);
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(res.cart.items.length, 0);
});

test('TEST F: ETA ("Find vegetarian food in Hyderabad with ETA under 30 minutes.")', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Find vegetarian food in Hyderabad with ETA under 30 minutes.',
    'demo',
    user.id,
    'test-f-eta'
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.max_eta_min, 30);
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.diet, 'veg');
  const etaMatches = Array.from(res.reply.matchAll(/ETA (\d+) min/g)).map((m) => Number(m[1]));
  for (const eta of etaMatches) {
    assert.ok(eta <= 30, `Found ETA ${eta} > 30`);
  }
});

test('TEST G: Allergens ("Find peanut-free vegetarian food.") never claims verified safety when data is missing', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Find peanut-free vegetarian food.',
    'demo',
    user.id,
    'test-g-allergen'
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.ok((trace.arguments.exclude_allergens as string[]).includes('peanut'));
  assert.equal(/peanut-free/i.test(res.reply), false);
  assert.match(res.reply, /safety cannot be confirmed|lacks verified ingredient and cross-contamination/i);
});

test('TEST H: Search-only ("Show me five vegetarian dishes. Do not add anything to my cart.")', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Show me five vegetarian dishes. Do not add anything to my cart.',
    'demo',
    user.id,
    'test-h-search-only'
  );
  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), ['search_dishes']);
  assert.equal(res.toolTraces.some((t) => t.tool === 'add_to_cart'), false);
  assert.equal(res.toolTraces.some((t) => t.tool === 'preview_order'), false);
  assert.equal(res.cart.items.length, 0);
  const bulletLines = res.reply.split('\n').filter((l) => l.startsWith('• '));
  assert.equal(bulletLines.length, 5);
});

test('TEST I: Quantity ("Add exactly 2 of the selected dish.") verifies cart quantity is 2', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 1000 });
  const sid = 'test-i-qty';
  await executeNaturalLanguageCommand('Show menu for Masala Point 100', 'demo', user.id, sid);
  await executeNaturalLanguageCommand('Add D2484 to my cart', 'demo', user.id, sid);
  const res2 = await executeNaturalLanguageCommand('Add exactly 2 of the selected dish.', 'demo', user.id, sid);
  // 1 (existing) + 2 (added) or set to 2; verify exact deterministic add_to_cart quantity=2 argument
  const addTrace = res2.toolTraces.find((t) => t.tool === 'add_to_cart');
  assert.ok(addTrace);
  assert.equal(addTrace.arguments.dish_id, 'D2484');
  assert.equal(addTrace.arguments.quantity, 2);
  assert.equal(res2.cart.items[0].quantity, 2);
});

test('TEST J: Confirmation (previewed order cannot be placed before explicit confirmation)', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 1000 });
  const sid = 'test-j-confirm';
  const addRes = await executeNaturalLanguageCommand('Add D2484 to my cart', 'demo', user.id, sid);
  assert.equal(addRes.toolTraces.some((t) => t.tool === 'preview_order'), false);
  const prevRes = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, sid);
  assert.equal(prevRes.requiresOrderConfirmation, true);
  assert.equal(prevRes.latestOrderId, undefined);
  assert.equal(prevRes.toolTraces.some((t) => t.tool === 'place_order'), false);

  // Invalid/unconfirmed confirmationId cannot place order
  assert.throws(
    () => placeOrderWithConfirmation({ userId: user.id, confirmationId: 'not-a-valid-cid' }),
    /Invalid, expired, used, or outdated confirmation_id/i
  );
});

test('TEST K: Cancellation (cancelled order status cannot advance afterward)', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 1000 });
  const sid = 'test-k-cancel';
  await executeNaturalLanguageCommand('Add D2484 to my cart', 'demo', user.id, sid);
  await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, sid);
  const confirmRes = await executeNaturalLanguageCommand('yes', 'demo', user.id, sid);
  const orderId = confirmRes.latestOrderId!;
  assert.ok(orderId);

  const cancelled = cancelOrder(orderId, user.id);
  assert.equal(cancelled.status, 'CANCELLED');

  const afterAdvance = advanceOrderStatus(orderId, user.id);
  assert.equal(afterAdvance.status, 'CANCELLED');
});

test('TEST L: Invalid dish ID asks for clarification instead of substituting another dish', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 1000 });
  const res = await executeNaturalLanguageCommand(
    'Add D99999 to my cart',
    'demo',
    user.id,
    'test-l-invalid-id'
  );
  assert.equal(res.askedClarifyingQuestion, true);
  assert.equal(res.toolTraces.some((t) => t.tool === 'add_to_cart'), false);
  assert.equal(res.cart.items.length, 0);
  assert.match(res.reply, /D99999.*not found/i);
});
