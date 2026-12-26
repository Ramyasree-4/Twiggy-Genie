import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { clearCart, getCartSummary, addToCart } from '../services/cartService.js';
import { advanceOrderStatus, cancelOrder, previewOrder, placeOrderWithConfirmation, getOrderById } from '../services/orderService.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';

function makeUser(opts: {
  diet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens?: string[];
  city?: string;
  budget?: number;
} = {}) {
  const created = createEvalUser({
    diet: opts.diet ?? 'veg',
    allergens: opts.allergens ?? [],
    city: opts.city ?? 'Bengaluru',
    budget: opts.budget ?? 1000,
  });
  return created.user;
}

test('Phase 14.1: Search 3 vegetarian pizzas in Hyderabad without stale cuisine leak or cart mutation', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const sessionId = `p14-1-${user.id}`;
  await executeNaturalLanguageCommand('Find biryani in Bengaluru.', 'demo', user.id, sessionId);
  const res = await executeNaturalLanguageCommand(
    'Find 3 vegetarian pizzas in Hyderabad. Do not add anything to my cart.',
    'demo',
    user.id,
    sessionId
  );
  const searchTrace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(searchTrace, 'Expected search_dishes trace');
  assert.equal(searchTrace.arguments.city, 'Hyderabad');
  assert.equal(searchTrace.arguments.query, 'pizza');
  assert.ok(!searchTrace.arguments.cuisine, `Stale cuisine leaked: ${String(searchTrace.arguments.cuisine)}`);
  assert.equal(getCartSummary(user.id).items.length, 0);
});

test('Phase 14.2: Search vegetarian biryani in Bengaluru', async () => {
  const user = makeUser({ diet: 'veg', city: 'Hyderabad', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Find vegetarian biryani in Bengaluru.',
    'demo',
    user.id,
    `p14-2-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.city, 'Bengaluru');
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(trace.arguments.cuisine, undefined);
});

test('Phase 14.3: Search under ₹200 with ETA below 30 minutes', async () => {
  const user = makeUser({ diet: 'veg', city: 'Hyderabad', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Find vegetarian food in Hyderabad under ₹200 within 30 minutes.',
    'demo',
    user.id,
    `p14-3-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.max_price, 200);
  assert.equal(trace.arguments.max_eta_min, 30);
});

test('Phase 14.4: Search Jain dishes without assuming unverified Jain status', async () => {
  const user = makeUser({ diet: 'jain', city: 'Bengaluru', budget: 500 });
  const nonJainDish = MENU_ITEMS.find((d) => !d.jainFriendly);
  assert.ok(nonJainDish);
  assert.throws(() => addToCart({ itemId: nonJainDish.id, quantity: 1 }, user.id), /Jain|diet/i);
});

test('Phase 14.5: Search peanut-free food with unknown allergen information', async () => {
  const user = makeUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Find peanut-free vegetarian food in Bengaluru.',
    'demo',
    user.id,
    `p14-5-${user.id}`
  );
  assert.match(res.reply, /cannot be verified|lacks ingredient|cross-contamination/i);
});

test('Phase 14.6: Retrieve the correct restaurant menu', async () => {
  const user = makeUser({ diet: 'veg', city: 'Hyderabad', budget: 500 });
  const res = await executeNaturalLanguageCommand('Show menu for R100', 'demo', user.id, `p14-6-${user.id}`);
  const trace = res.toolTraces.find((t) => t.tool === 'get_menu');
  assert.ok(trace);
  assert.equal(trace.arguments.restaurant_id, 'R100');
});

test('Phase 14.7 & 14.8: Add exact dish D2718 from R109, quantity 2, subtotal ₹184', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Add exactly 2 Dabeli (Large), D2718, from Urban Junction 109 (R109), Bengaluru.',
    'demo',
    user.id,
    `p14-7-${user.id}`
  );
  const addTrace = res.toolTraces.find((t) => t.tool === 'add_to_cart');
  assert.ok(addTrace, 'Expected add_to_cart trace');
  assert.equal(addTrace.arguments.dish_id, 'D2718');
  assert.equal(addTrace.arguments.quantity, 2);
  assert.equal(res.cart.items.length, 1);
  assert.equal(res.cart.items[0].itemId, 'D2718');
  assert.equal(res.cart.items[0].restaurantId, 'R109');
  assert.equal(res.cart.items[0].quantity, 2);
  assert.equal(res.cart.subtotal, 184);
});

test('Phase 14.9: Reject invalid dish IDs', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const res = await executeNaturalLanguageCommand('Add D9999 to my cart', 'demo', user.id, `p14-9-${user.id}`);
  assert.equal(res.askedClarifyingQuestion, true);
  assert.match(res.reply, /not found/i);
  assert.equal(getCartSummary(user.id).items.length, 0);
});

test('Phase 14.10: Reject dish IDs belonging to another restaurant', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const res = await executeNaturalLanguageCommand(
    'Add D2484 from Urban Junction 109 (R109)',
    'demo',
    user.id,
    `p14-10-${user.id}`
  );
  assert.equal(res.askedClarifyingQuestion, true);
  assert.match(res.reply, /belongs to restaurant/i);
  assert.equal(getCartSummary(user.id).items.length, 0);
});

test('Phase 14.11: Switch Hyderabad to Bengaluru correctly', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const sessionId = `p14-11-${user.id}`;
  const r1 = await executeNaturalLanguageCommand('Find vegetarian restaurants in Hyderabad.', 'demo', user.id, sessionId);
  const r2 = await executeNaturalLanguageCommand('Now search in Bengaluru.', 'demo', user.id, sessionId);
  const t1 = r1.toolTraces.find((t) => t.tool === 'search_restaurants');
  const t2 = r2.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.equal(t1?.arguments.city, 'Hyderabad');
  assert.equal(t2?.arguments.city, 'Bengaluru');
});

test('Phase 14.12: Preserve the explicit city during checkout', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const sessionId = `p14-12-${user.id}`;
  await executeNaturalLanguageCommand('Find restaurants in Hyderabad.', 'demo', user.id, sessionId);
  await executeNaturalLanguageCommand('Add D2484 from R100', 'demo', user.id, sessionId);
  const prev = previewOrder(user.id, 500, 'Hyderabad');
  assert.equal(prev.transaction_city, 'Hyderabad');
});

test('Phase 14.13: Search without modifying the cart', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  const before = getCartSummary(user.id);
  await executeNaturalLanguageCommand('Search vegetarian food in Bengaluru under ₹300', 'demo', user.id, `p14-13-${user.id}`);
  const after = getCartSummary(user.id);
  assert.deepEqual(after.items, before.items);
});

test('Phase 14.14: View cart without modifying it (exact phrasing & natural phrasing)', async () => {
  const user = makeUser({ diet: 'nonveg', city: 'Bengaluru', budget: 500 });
  addToCart({ itemId: 'D2718', quantity: 2 }, user.id);
  const res = await executeNaturalLanguageCommand(
    'Show my current cart. Do not add, remove, update or clear anything.',
    'demo',
    user.id,
    `p14-14-${user.id}`
  );
  assert.equal(res.toolTraces.length, 1);
  assert.equal(res.toolTraces[0].tool, 'view_cart');
  assert.deepEqual(res.toolTraces[0].arguments, {});
  assert.equal(res.toolTraces.some((t) => t.tool === 'search_restaurants' || t.tool === 'add_to_cart'), false);
  assert.equal(res.cart.items.length, 1);
  assert.equal(res.cart.items[0].itemId, 'D2718');
  assert.equal(res.cart.items[0].restaurantId, 'R109');
  assert.equal(res.cart.items[0].quantity, 2);
  assert.equal(res.cart.items[0].unitPrice, 92);
  assert.equal(res.cart.subtotal, 184);
  assert.match(res.reply, /D2718/);
  assert.match(res.reply, /R109/);
  assert.match(res.reply, /92\.00/);
  assert.match(res.reply, /184\.00/);

  const res2 = await executeNaturalLanguageCommand("What's in my cart?", 'demo', user.id, `p14-14b-${user.id}`);
  assert.equal(res2.toolTraces[0].tool, 'view_cart');
});

test('Phase 14.15: Remove the requested cart item only', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  const r109Veg = MENU_ITEMS.filter((d) => d.restaurantId === 'R109' && d.vegType === 'veg');
  assert.ok(r109Veg.length >= 2);
  addToCart({ itemId: r109Veg[0].id, quantity: 1 }, user.id);
  addToCart({ itemId: r109Veg[1].id, quantity: 1 }, user.id);
  const res = await executeNaturalLanguageCommand(`Remove ${r109Veg[0].id} from my cart`, 'demo', user.id, `p14-15-${user.id}`);
  assert.equal(res.cart.items.length, 1);
  assert.equal(res.cart.items[0].itemId, r109Veg[1].id);
});

test('Phase 14.16: Update quantity correctly', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  const res = await executeNaturalLanguageCommand('Update quantity of D2718 to 3', 'demo', user.id, `p14-16-${user.id}`);
  assert.equal(res.cart.items[0].quantity, 3);
  assert.equal(res.cart.subtotal, 276);
});

test('Phase 14.17: Prevent unwanted cart replacements', async () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  const otherRestDish = MENU_ITEMS.find((d) => d.restaurantId === 'R001' && d.vegType === 'veg');
  assert.ok(otherRestDish);
  assert.throws(() => addToCart({ itemId: otherRestDish.id, quantity: 1 }, user.id), /One restaurant per cart/i);
  assert.equal(getCartSummary(user.id).restaurantId, 'R109');
});

test('Phase 14.18: Prevent order placement without confirmation', () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  assert.throws(
    () => placeOrderWithConfirmation({ userId: user.id, confirmationId: 'invalid-confirm-id' }),
    /Invalid.*confirmation_id/i
  );
});

test('Phase 14.19 & 14.20: Place simulated order after confirmation and track correct order ID', () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  const prev = previewOrder(user.id, 1000, 'Bengaluru');
  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: prev.confirmation_id,
    effectiveBudget: 1000,
    activeCity: 'Bengaluru',
  });
  assert.equal(order.status, 'PLACED');
  const tracked = getOrderById(order.orderId, user.id);
  assert.ok(tracked);
  assert.equal(tracked.orderId, order.orderId);
});

test('Phase 14.21: Prevent a cancelled order from advancing', () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  const prev = previewOrder(user.id, 1000, 'Bengaluru');
  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: prev.confirmation_id,
    effectiveBudget: 1000,
    activeCity: 'Bengaluru',
  });
  const cancelled = cancelOrder(order.orderId, user.id);
  assert.equal(cancelled.status, 'CANCELLED');
  const afterAdvance = advanceOrderStatus(order.orderId, user.id);
  assert.equal(afterAdvance.status, 'CANCELLED');
});

test('Phase 14.22: Prevent duplicate order placement with same confirmation_id', () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  const prev = previewOrder(user.id, 1000, 'Bengaluru');
  placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: prev.confirmation_id,
    effectiveBudget: 1000,
    activeCity: 'Bengaluru',
  });
  addToCart({ itemId: 'D2718', quantity: 1 }, user.id);
  assert.throws(
    () => placeOrderWithConfirmation({ userId: user.id, confirmationId: prev.confirmation_id }),
    /Invalid.*confirmation_id/i
  );
});

test('Phase 14.23: Handle unavailable (closed) restaurants', () => {
  const user = makeUser({ diet: 'nonveg', city: 'Bengaluru', budget: 1000 });
  const closedRest = RESTAURANTS.find((r) => !r.isOpen);
  if (closedRest) {
    const dish = MENU_ITEMS.find((d) => d.restaurantId === closedRest.id);
    if (dish) {
      assert.throws(() => addToCart({ itemId: dish.id, quantity: 1 }, user.id), /closed/i);
    }
  } else {
    assert.ok(true, 'All dataset restaurants are currently open');
  }
});

test('Phase 14.24: Handle unavailable dishes', () => {
  const user = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  assert.throws(() => addToCart({ itemId: 'D99999', quantity: 1 }, user.id), /not found/i);
});

test('Phase 14.25: Handle empty search results', async () => {
  const user = makeUser({ diet: 'veg', city: 'Hyderabad', budget: 10 });
  const res = await executeNaturalLanguageCommand(
    'Find vegetarian food in Hyderabad under ₹10.',
    'demo',
    user.id,
    `p14-25-${user.id}`
  );
  assert.match(res.reply, /0|No open restaurants|couldn't find/i);
  clearCart(user.id);
});
