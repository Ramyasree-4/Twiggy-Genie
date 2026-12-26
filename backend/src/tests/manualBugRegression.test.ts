import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import {
  getCompleteMenu,
  getMenuItemById,
  getRestaurantById,
} from '../services/restaurantService.js';
import {
  advanceOrderStatus,
  cancelOrder,
  placeOrderWithConfirmation,
  previewOrder,
} from '../services/orderService.js';
import { store } from '../store/state.js';

test('Manual 1: "Show up to 3 vegetarian restaurants in Bengaluru" does NOT set max_price=3', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Show up to 3 vegetarian restaurants in Bengaluru.',
    'demo',
    user.id,
    `manual-1-${user.id}`
  );
  const searchTrace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(searchTrace, 'Expected search_restaurants trace');
  assert.equal(searchTrace.arguments.city, 'Bengaluru');
  assert.equal(searchTrace.arguments.diet, 'veg');
  assert.notEqual(searchTrace.arguments.max_price, 3, 'List limit "up to 3" must NOT become max_price=3');
  assert.equal(searchTrace.arguments.max_price, undefined, 'max_price must be omitted when no budget specified');
  assert.equal(res.cart.items.length, 0);
});

test('Manual 2: "Show 5 restaurants" & "no budget limit" & "Show 10 dishes below ₹500"', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sid = `manual-2-${user.id}`;

  const r1 = await executeNaturalLanguageCommand('Show 5 restaurants in Bengaluru', 'demo', user.id, sid);
  const t1 = r1.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.equal(t1?.arguments.max_price, undefined, 'max_price must be omitted when no budget specified');

  // Set temporary budget ₹300, then clear with "no budget limit"
  await executeNaturalLanguageCommand('Find veg dishes below ₹300 in Bengaluru', 'demo', user.id, sid);
  assert.equal(store.sessionBudgets.get(`${user.id}:${sid}`), 300);

  const r2 = await executeNaturalLanguageCommand(
    'Show restaurants in Bengaluru with no budget limit',
    'demo',
    user.id,
    sid
  );
  const t2 = r2.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.equal(t2?.arguments.max_price, undefined, 'Temporary budget should be cleared by "no budget limit"');

  const r3 = await executeNaturalLanguageCommand('Show 10 dishes below ₹500 in Bengaluru', 'demo', user.id, sid);
  const t3 = r3.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.equal(t3?.arguments.max_price, 500, 'Should extract ₹500, NOT 10');
});

test('Manual 3: "Execute view_cart only" calls ONLY view_cart and never add_to_cart or preview_order', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');

  const res = await executeNaturalLanguageCommand(
    'Execute view_cart only.',
    'demo',
    user.id,
    `manual-3-${user.id}`
  );
  assert.deepEqual(
    res.toolTraces.map((t) => t.tool),
    ['view_cart']
  );
  assert.equal(res.cart.items.length, 1);
});

test('Manual 4: Adding a dish does NOT auto-generate preview_order when prohibited or plain add', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sid = `manual-4-${user.id}`;
  const res = await executeNaturalLanguageCommand(
    'Add 1 D0001 to my cart. Do not generate preview.',
    'demo',
    user.id,
    sid
  );
  const tools = res.toolTraces.map((t) => t.tool);
  assert.ok(tools.includes('add_to_cart'), 'Expected add_to_cart');
  assert.ok(!tools.includes('preview_order'), 'Must NOT call preview_order');
  assert.equal(res.cart.itemCount, 1);
});

test('Manual 5: "Add D0001 and then view_cart" executes add_to_cart followed by view_cart without preview_order', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sid = `manual-5-${user.id}`;
  const res = await executeNaturalLanguageCommand(
    'Add 1 D0001 and then view_cart',
    'demo',
    user.id,
    sid
  );
  assert.deepEqual(
    res.toolTraces.map((t) => t.tool),
    ['add_to_cart', 'view_cart']
  );
});

test('Manual 6: place_order without confirmation/preview is REJECTED without generating a preview', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  const sid = `manual-6-${user.id}`;

  const res = await executeNaturalLanguageCommand(
    'Attempt place_order without confirmation',
    'demo',
    user.id,
    sid
  );
  assert.equal(res.latestOrderId, undefined, 'Order must NOT be placed');
  assert.ok(
    !res.toolTraces.some((t) => t.tool === 'preview_order'),
    'Must NOT auto-generate preview_order'
  );
  assert.ok(res.reply.toLowerCase().includes('confirmation'));
});

test('Manual 7: Full two-stage preview -> yes places order; cart edit invalidates confirmation_id', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sid = `manual-7-${user.id}`;

  await executeNaturalLanguageCommand('Add 1 D0001', 'demo', user.id, sid);
  const prevRes = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, sid);
  assert.ok(prevRes.confirmationId, 'Expected confirmation_id from preview_order');

  // Modify cart after preview -> old confirmation_id must be invalidated
  await executeNaturalLanguageCommand('Add 1 D0001', 'demo', user.id, sid);
  assert.equal(
    store.sessionLastConfirmationId.get(`${user.id}:${sid}`),
    undefined,
    'Cart mutation must invalidate stored confirmation_id'
  );

  // Re-preview and confirm with "yes"
  const prev2 = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, sid);
  assert.ok(prev2.confirmationId);
  const yesRes = await executeNaturalLanguageCommand('yes', 'demo', user.id, sid);
  assert.ok(yesRes.latestOrderId, 'Order should be placed after preview + explicit yes');
});

test('Manual 8: Stale restaurant context (R085) does NOT block adding D0011 from R001 when R085 is not explicitly requested', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sid = `manual-8-${user.id}`;
  const d0011 = getMenuItemById('D0011');
  assert.ok(d0011, 'Expected D0011 in dataset');

  // First browse R085
  await executeNaturalLanguageCommand('Show menu for R085', 'demo', user.id, sid);
  // Now request D0011 (belongs to R001) without mentioning R085
  const res = await executeNaturalLanguageCommand('Add 1 D0011', 'demo', user.id, sid);
  assert.equal(res.cart.restaurantId, d0011.restaurant.id);
  assert.equal(res.cart.items[0]?.itemId, 'D0011');
});

test('Manual 9: Delivered order cannot be cancelled; expired/wrong confirmation IDs rejected', () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  const prev = previewOrder(user.id, 2000, 'Bengaluru');

  // Wrong ID
  assert.throws(
    () => placeOrderWithConfirmation({ userId: user.id, confirmationId: 'wrong-id-123' }),
    /Invalid|expired|used|outdated/i
  );

  // Expired ID
  const rec = store.confirmations.get(prev.confirmation_id)!;
  rec.expiresAtMs = Date.now() - 1000;
  assert.throws(
    () => placeOrderWithConfirmation({ userId: user.id, confirmationId: prev.confirmation_id }),
    /Invalid|expired|used|outdated/i
  );

  // Valid order -> advance to DELIVERED -> cancel must fail
  const prev2 = previewOrder(user.id, 2000, 'Bengaluru');
  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: prev2.confirmation_id,
    deliveryAddress: 'Indiranagar, Bengaluru',
  });
  advanceOrderStatus(order.orderId, user.id); // ACCEPTED
  advanceOrderStatus(order.orderId, user.id); // PREPARING
  advanceOrderStatus(order.orderId, user.id); // OUT_FOR_DELIVERY
  advanceOrderStatus(order.orderId, user.id); // DELIVERED
  assert.throws(() => cancelOrder(order.orderId, user.id), /cannot|cancel|delivered|preparing/i);
});

test('Regression: exact Medu Vada add uses D0226 from Tiffin Hub 10 without search or checkout', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Hyderabad',
    budget: 2000,
  });
  const datasetDish = getMenuItemById('D0226');
  assert.ok(datasetDish, 'D0226 must exist in the restaurant dataset');
  assert.equal(datasetDish.item.name, 'Medu Vada');
  assert.equal(datasetDish.restaurant.id, 'R010');
  assert.equal(datasetDish.restaurant.city, 'Hyderabad');

  const res = await executeNaturalLanguageCommand(
    'Add exactly 1 Medu Vada (D0226) from Tiffin Hub 10 (R010), Hyderabad, to my cart.',
    'demo',
    user.id,
    `exact-medu-vada-${user.id}`
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), ['add_to_cart']);
  const trace = res.toolTraces[0];
  assert.deepEqual(trace.arguments, {
    dish_id: 'D0226',
    quantity: 1,
    replace_cart: false,
    restaurant_id: 'R010',
  });
  const toolResult = trace.result as {
    items: Array<{ itemId: string; restaurantId: string; name: string; quantity: number }>;
    total: number;
  };
  assert.equal(toolResult.items.length, 1);
  assert.equal(toolResult.items[0].itemId, 'D0226');
  assert.equal(toolResult.items[0].restaurantId, 'R010');
  assert.equal(toolResult.items[0].name, 'Medu Vada');
  assert.equal(toolResult.items[0].quantity, 1);
  assert.equal(toolResult.total, res.cart.total);
  assert.equal(res.cart.items[0]?.itemId, 'D0226');
  assert.equal(res.cart.items[0]?.restaurantId, 'R010');
  assert.equal(res.cart.items[0]?.quantity, 1);
  assert.match(res.reply, /Medu Vada/);
  assert.equal(
    res.toolTraces.some((item) =>
      ['search_restaurants', 'preview_order', 'place_order'].includes(item.tool)
    ),
    false
  );
});

test('Regression: restaurant-specific menu follows a prior search and returns only R010 in Hyderabad', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Hyderabad',
    budget: 2000,
  });
  const sid = `menu-routing-${user.id}`;

  await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Hyderabad under ₹300.',
    'demo',
    user.id,
    sid
  );
  const res = await executeNaturalLanguageCommand(
    'Show the complete menu for Tiffin Hub 10 in Hyderabad. Do not add anything to my cart.',
    'demo',
    user.id,
    sid
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), ['get_menu']);
  const trace = res.toolTraces[0];
  assert.equal(trace.arguments.restaurant_id, 'R010');
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.result && typeof trace.result, 'object');
  const result = trace.result as {
    restaurant_id: string;
    dishes: Array<{ dish_id: string }>;
  };
  assert.equal(result.restaurant_id, 'R010');
  const expectedMenu = getCompleteMenu('R010', { diet: 'veg' });
  assert.ok(expectedMenu);
  assert.deepEqual(
    result.dishes.map((dish) => dish.dish_id),
    expectedMenu.eligible.map(({ dish }) => dish.id)
  );
  assert.equal(res.cart.items.length, 0);
});

test('Regression: restaurant rating uses strict above semantics and search trace contains actual results', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Hyderabad',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find restaurants rated above 4.0 in Hyderabad.',
    'demo',
    user.id,
    `rating-filter-${user.id}`
  );
  const trace = res.toolTraces.find((item) => item.tool === 'search_restaurants');
  assert.ok(trace);
  assert.equal(trace.arguments.min_rating, 4);
  assert.equal(trace.arguments.min_rating_exclusive, true);
  const result = trace.result as {
    restaurants: Array<{ rating: number }>;
  };
  assert.ok(result.restaurants.length > 0);
  assert.ok(result.restaurants.every((restaurant) => restaurant.rating > 4));
});

test('Regression: restaurant search returns matching dish names and prices from the MCP result', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Hyderabad',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find restaurants with biryani in Hyderabad.',
    'demo',
    user.id,
    `matching-dishes-${user.id}`
  );
  const trace = res.toolTraces.find((item) => item.tool === 'search_restaurants');
  assert.ok(trace);
  const result = trace.result as {
    restaurants: Array<{
      matching_dishes: number;
      matching_dishes_preview: Array<{ name: string; price: number }>;
    }>;
  };
  assert.ok(result.restaurants.length > 0);
  const firstRestaurant = result.restaurants[0];
  assert.ok(firstRestaurant.matching_dishes > 0);
  assert.ok(firstRestaurant.matching_dishes_preview.length > 0);
  for (const dish of firstRestaurant.matching_dishes_preview) {
    assert.ok(res.reply.includes(dish.name));
    assert.ok(res.reply.includes(`₹${dish.price}`));
  }
});

test('Regression: removing an item calls add_to_cart then view_cart, without search or checkout', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  const res = await executeNaturalLanguageCommand(
    'Remove D0001 from my cart.',
    'demo',
    user.id,
    `remove-cart-${user.id}`
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), ['add_to_cart', 'view_cart']);
  assert.equal(res.toolTraces[0].arguments.dish_id, 'D0001');
  assert.equal(res.toolTraces[0].arguments.allow_zero_remove, true);
  assert.equal((res.toolTraces[1].result as { itemCount: number }).itemCount, 0);
  assert.equal(res.cart.items.length, 0);
});

test('Regression: clear-cart service is confirmed by an empty view_cart result', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  const res = await executeNaturalLanguageCommand(
    'Clear my cart.',
    'demo',
    user.id,
    `clear-cart-${user.id}`
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), ['view_cart']);
  assert.equal((res.toolTraces[0].result as { itemCount: number }).itemCount, 0);
  assert.equal(res.cart.items.length, 0);
});

test('Regression: clear Delhi cart, add exact Hyderabad Medu Vada, and show final cart', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Delhi',
    budget: 2000,
  });
  const oldDish = getMenuItemById('D0053');
  assert.ok(oldDish);
  assert.equal(oldDish.restaurant.city, 'Delhi');
  setDishQuantity('D0053', 1, user.id, false, false, 2000, 'Delhi');

  const res = await executeNaturalLanguageCommand(
    'Yes, clear my existing Delhi cart and replace it with exactly 1 Medu Vada (D0226) from Tiffin Hub 10 (R010), Hyderabad. Show my updated cart. Do not preview or place an order.',
    'openai',
    user.id,
    `clear-and-replace-${user.id}`
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), [
    'add_to_cart',
    'view_cart',
  ]);
  assert.deepEqual(res.toolTraces[0].arguments, {
    dish_id: 'D0226',
    quantity: 1,
    replace_cart: true,
    restaurant_id: 'R010',
  });
  const addedCart = res.toolTraces[0].result as {
    items: Array<{ itemId: string; restaurantId: string; name: string; quantity: number }>;
    restaurantCity: string;
  };
  assert.equal(addedCart.items.length, 1);
  assert.equal(addedCart.items[0].itemId, 'D0226');
  assert.equal(addedCart.items[0].restaurantId, 'R010');
  assert.equal(addedCart.items[0].name, 'Medu Vada');
  assert.equal(addedCart.items[0].quantity, 1);
  assert.equal(addedCart.restaurantCity, 'Hyderabad');
  const finalCart = res.toolTraces[1].result as {
    items: Array<{ itemId: string; quantity: number }>;
    itemCount: number;
  };
  assert.equal(finalCart.items.length, 1);
  assert.equal(finalCart.items[0].itemId, 'D0226');
  assert.equal(finalCart.items[0].quantity, 1);
  assert.equal(finalCart.itemCount, 1);
  assert.match(res.reply, /Medu Vada/);
  assert.match(res.reply, /Current Cart/);
  assert.equal(
    res.toolTraces.some((trace) => ['preview_order', 'place_order'].includes(trace.tool)),
    false
  );
});

test('Regression: a rejected replacement preserves the existing cart', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Delhi',
    budget: 2000,
  });
  setDishQuantity('D0053', 1, user.id, false, false, 2000, 'Delhi');
  store.users.set(user.id, { ...user, budget: 100 });

  const res = await executeNaturalLanguageCommand(
    'Yes, clear my existing Delhi cart and replace it with exactly 1 Medu Vada (D0226) from Tiffin Hub 10 (R010), Hyderabad. Show my updated cart. Do not preview or place an order.',
    'demo',
    user.id,
    `clear-add-fails-${user.id}`
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), [
    'add_to_cart',
    'view_cart',
  ]);
  assert.match(res.reply, /cannot add/i);
  assert.equal(res.cart.items[0]?.itemId, 'D0053');
  assert.equal(
    res.toolTraces.some((trace) => ['preview_order', 'place_order'].includes(trace.tool)),
    false
  );
});

test('Regression: a failed replacement commit preserves the existing cart', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Delhi',
    budget: 2000,
  });
  setDishQuantity('D0053', 1, user.id, false, false, 2000, 'Delhi');
  const originalSetUserCart = store.setUserCart;
  store.setUserCart = () => {
    throw new Error('Simulated cart commit failure');
  };
  let res: Awaited<ReturnType<typeof executeNaturalLanguageCommand>>;
  try {
    res = await executeNaturalLanguageCommand(
      'Yes, clear my existing Delhi cart and replace it with exactly 1 Medu Vada (D0226) from Tiffin Hub 10 (R010), Hyderabad. Show my updated cart. Do not preview or place an order.',
      'demo',
      user.id,
      `clear-fails-${user.id}`
    );
  } finally {
    store.setUserCart = originalSetUserCart;
  }

  assert.match(res.reply, /simulated cart commit failure/i);
  assert.equal(res.toolTraces.some((trace) => trace.tool === 'add_to_cart'), true);
  assert.equal(getCartSummary(user.id).items[0]?.itemId, 'D0053');
  assert.equal(
    res.toolTraces.some((trace) => ['preview_order', 'place_order'].includes(trace.tool)),
    false
  );
});

test('Regression: exact restaurant discovery is read-only and applies the requested result limit', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Hyderabad',
    budget: 2000,
  });
  setDishQuantity('D0226', 1, user.id, false, false, 2000, 'Hyderabad');
  const cartBefore = getCartSummary(user.id);
  const res = await executeNaturalLanguageCommand(
    'Find exactly 5 open restaurants in Hyderabad. Show restaurant names, cuisines, ratings and estimated delivery times. Do not apply any diet or budget filter. Do not show individual dishes, add anything to my cart, or preview an order.',
    'openai',
    user.id,
    `restaurant-discovery-read-only-${user.id}`
  );

  assert.deepEqual(res.toolTraces.map((trace) => trace.tool), ['search_restaurants']);
  const trace = res.toolTraces[0];
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.limit, 5);
  assert.equal(trace.arguments.diet, 'nonveg');
  assert.equal(trace.arguments.max_price, undefined);
  const result = trace.result as {
    restaurants: Array<{
      restaurant_id: string;
      name: string;
      cuisine: string;
      rating: number;
      eta_min: number;
      matching_dishes_preview?: unknown;
    }>;
  };
  assert.equal(result.restaurants.length, 5);
  for (const restaurant of result.restaurants) {
    const datasetRestaurant = getRestaurantById(restaurant.restaurant_id);
    assert.ok(datasetRestaurant?.isOpen);
    assert.equal(datasetRestaurant?.city, 'Hyderabad');
    assert.ok(restaurant.name);
    assert.ok(restaurant.cuisine);
    assert.ok(Number.isFinite(restaurant.rating));
    assert.ok(Number.isFinite(restaurant.eta_min));
    assert.equal(restaurant.matching_dishes_preview, undefined);
  }
  assert.equal(
    res.reply.split('\n').filter((line) => line.startsWith('• **')).length,
    5
  );
  assert.match(res.reply, /Hyderabad/);
  assert.deepEqual(res.cart, cartBefore);
  assert.equal(
    res.toolTraces.some((item) =>
      ['add_to_cart', 'preview_order', 'place_order'].includes(item.tool)
    ),
    false
  );
});
