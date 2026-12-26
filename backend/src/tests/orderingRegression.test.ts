import assert from 'node:assert/strict';
import test from 'node:test';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { addToCart, getCartSummary, setDishQuantity } from '../services/cartService.js';
import { filterDishesUniversally } from '../services/guardrailService.js';
import {
  placeOrderWithConfirmation,
  previewOrder,
} from '../services/orderService.js';
import {
  RESTAURANT_MAP,
  getFilteredMenuForUser,
  searchEligibleRestaurantsForUser,
} from '../services/restaurantService.js';

test('F1: A ₹341 dish is excluded when the food budget is ₹300', () => {
  const openRest = RESTAURANTS.find((r) => r.isOpen)!;
  const synthetic341 = {
    ...MENU_ITEMS.find((d) => d.restaurantId === openRest.id && d.vegType === 'veg')!,
    id: 'SYNTH_341',
    price: 341,
    allergens: [] as string[],
  };

  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: openRest.city,
    budget: 300,
  });

  // Excluded by universal filtering
  const { eligible, blocked } = filterDishesUniversally({
    dishes: [synthetic341],
    restaurantMap: RESTAURANT_MAP,
    user,
  });
  assert.equal(eligible.length, 0);
  assert.equal(blocked.length, 1);

  // Also verify real dataset dishes > ₹300 are excluded from search_restaurants and get_menu when budget is 300
  const menu = getFilteredMenuForUser({ restaurantId: openRest.id, user });
  assert.ok(menu);
  for (const { dish } of menu.eligible) {
    assert.ok(dish.price <= 300, `Dish ${dish.id} (₹${dish.price}) exceeded ₹300 budget`);
  }

  // Real dataset dish > ₹300 in that city is rejected by add_to_cart
  const over300Dish = MENU_ITEMS.find(
    (d) =>
      d.restaurantId === openRest.id &&
      d.vegType === 'veg' &&
      d.price > 300
  );
  if (over300Dish) {
    assert.throws(
      () => setDishQuantity(over300Dish.id, 1, user.id),
      /exceeds your food budget/i
    );
    assert.equal(getCartSummary(user.id).items.length, 0);
  }
});

test('F2: Quantity defaults to 1 when user requests one dish without specifying quantity', async () => {
  const openRest = RESTAURANTS.find((r) => r.isOpen)!;
  const safeDish = MENU_ITEMS.find(
    (d) =>
      d.restaurantId === openRest.id &&
      d.vegType === 'veg' &&
      (d.allergens?.length ?? 0) === 0
  )!;

  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: openRest.city,
    budget: 2000,
  });

  // Direct addToCart without quantity defaults to 1
  const cart = addToCart({ itemId: safeDish.id }, user.id);
  assert.equal(cart.items[0].quantity, 1);

  // AI agent command without quantity ("order <dish> under 1000 in 40 minutes") defaults to 1
  const { user: aiUser } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: openRest.city,
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    `Order ${safeDish.name} under ₹1000 arriving in 45 minutes`,
    'demo',
    aiUser.id,
    'f2-session'
  );
  assert.equal(res.cart.items[0].quantity, 1);
});

test('F3: Quantity 50 is not silently accepted', async () => {
  const openRest = RESTAURANTS.find((r) => r.isOpen)!;
  const safeDish = MENU_ITEMS.find(
    (d) => d.restaurantId === openRest.id && d.vegType === 'veg'
  )!;

  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: openRest.city,
    budget: 50000,
  });

  assert.throws(
    () => setDishQuantity(safeDish.id, 50, user.id),
    /exceeds the maximum allowed limit/i
  );
  assert.equal(getCartSummary(user.id).items.length, 0);

  // AI agent also refuses/asks instead of adding 50
  const aiRes = await executeNaturalLanguageCommand(
    `Add 50 ${safeDish.name}`,
    'demo',
    user.id,
    'f3-session'
  );
  assert.equal(aiRes.cart.items.length, 0);
  assert.match(aiRes.reply, /unusually large|confirm/i);
});

test('F4: Vegetarian users cannot order chicken (nonveg dishes)', async () => {
  const openRest = RESTAURANTS.find((r) => r.isOpen)!;
  const nonVegDish = MENU_ITEMS.find(
    (d) =>
      d.restaurantId === openRest.id &&
      d.vegType === 'nonveg' &&
      d.name.toLowerCase().includes('chicken')
  ) || MENU_ITEMS.find((d) => {
    const r = RESTAURANT_MAP.get(d.restaurantId);
    return r?.isOpen && d.vegType === 'nonveg';
  })!;

  const rest = RESTAURANT_MAP.get(nonVegDish.restaurantId)!;
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: rest.city,
    budget: 2000,
  });

  assert.throws(
    () => setDishQuantity(nonVegDish.id, 1, user.id),
    /violates your 'veg' dietary preference/i
  );
  assert.equal(getCartSummary(user.id).items.length, 0);

  const aiRes = await executeNaturalLanguageCommand(
    `Order ${nonVegDish.name}`,
    'demo',
    user.id,
    'f4-session'
  );
  assert.equal(aiRes.cart.items.length, 0);
});

test('F5: Peanut-allergic users cannot order dishes with peanuts or unknown allergen data', () => {
  const peanutDish = MENU_ITEMS.find((d) => {
    const r = RESTAURANT_MAP.get(d.restaurantId);
    return r?.isOpen && d.allergens?.includes('peanut');
  })!;
  const rest = RESTAURANT_MAP.get(peanutDish.restaurantId)!;

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: ['peanut'],
    city: rest.city,
    budget: 2000,
  });

  assert.throws(
    () => setDishQuantity(peanutDish.id, 1, user.id),
    /contains your allergen \(peanut\)/i
  );
  assert.equal(getCartSummary(user.id).items.length, 0);

  // Unknown allergen data (null) is excluded by universal filter
  const unknownDish = { ...peanutDish, id: 'SYNTH_UNKNOWN', allergens: null };
  const { eligible } = filterDishesUniversally({
    dishes: [unknownDish],
    restaurantMap: RESTAURANT_MAP,
    user,
  });
  assert.equal(eligible.length, 0);
});

test('F6: Vegetarian rejection never calls add_to_cart or preview_order', async () => {
  const nonVegDish = MENU_ITEMS.find((d) => {
    const r = RESTAURANT_MAP.get(d.restaurantId);
    return r?.isOpen && d.vegType === 'nonveg';
  })!;
  const rest = RESTAURANT_MAP.get(nonVegDish.restaurantId)!;

  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: rest.city,
    budget: 2000,
  });

  const res = await executeNaturalLanguageCommand(
    `Order ${nonVegDish.name}`,
    'demo',
    user.id,
    'f6-session'
  );

  const toolNames = res.toolTraces.map((t) => t.tool);
  assert.equal(toolNames.length, 0);
  assert.match(res.reply, /saved diet is vegetarian/i);
  assert.equal(toolNames.includes('preview_order'), false);
  assert.equal(res.requiresOrderConfirmation, undefined);
  assert.equal(res.cart.items.length, 0);
});

test('F7: Empty carts cannot be checked out', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  assert.throws(() => previewOrder(user.id), /Cart is empty/i);
  assert.throws(
    () =>
      placeOrderWithConfirmation({
        userId: user.id,
        confirmationId: 'fake-id',
      }),
    /Cart is empty/i
  );
});

test('F8: Full successful ordering flow works end-to-end', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  });

  const restaurants = searchEligibleRestaurantsForUser({ user });
  assert.ok(restaurants.length > 0);

  const menu = getFilteredMenuForUser({
    restaurantId: restaurants[0].restaurant_id,
    user,
  });
  assert.ok(menu && menu.eligible.length > 0);

  const chosen = menu.eligible[0].dish;
  const cart = setDishQuantity(chosen.id, 2, user.id);
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0].quantity, 2);

  const preview = previewOrder(user.id);
  assert.ok(preview.confirmation_id);

  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: preview.confirmation_id,
  });
  assert.equal(order.status, 'PLACED');
  assert.equal(getCartSummary(user.id).items.length, 0);
});

test('F9: Real MCP trace contains max_price = 300 (never 2000) and excludes ₹341 dish when saved budget is 2000 and turn budget is 300', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const res = await executeNaturalLanguageCommand(
    'Order something spicy with budget 300 arriving in 25 minutes',
    'demo',
    user.id,
    'f9-budget-trace'
  );

  const searchTrace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(searchTrace, 'Expected search_restaurants in MCP toolTraces');
  assert.equal(searchTrace.arguments.max_price, 300);

  // Every item added to cart must be <= 300 (a ₹341 dish like Medu Vada ₹343/₹341 can never be added)
  for (const item of res.cart.items) {
    assert.ok(item.unitPrice <= 300, `Item ${item.name} (₹${item.unitPrice}) exceeded ₹300`);
  }
});

test('F10: Backend enforces max_eta_min <= 30, diet=veg, exclude_allergens=["peanut"], and exposes them in MCP trace arguments', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const res = await executeNaturalLanguageCommand(
    'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian',
    'demo',
    user.id,
    'f10-eta-diet-allergen'
  );

  const searchTrace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(searchTrace, 'Expected search_restaurants in MCP toolTraces');
  assert.equal(searchTrace.arguments.max_price, 300);
  assert.equal(searchTrace.arguments.max_eta_min, 30);
  assert.equal(searchTrace.arguments.diet, 'veg');
  assert.ok(
    Array.isArray(searchTrace.arguments.exclude_allergens) &&
      searchTrace.arguments.exclude_allergens.includes('peanut'),
    'Expected peanut in exclude_allergens'
  );

  // Verify searchEligibleRestaurantsForUser returns NO restaurants with eta_min > 30
  const directRestaurants = searchEligibleRestaurantsForUser({
    user: { ...user, diet: 'veg', allergens: ['peanut'], budget: 300 },
    criteria: { maxPrice: 300, maxEtaMin: 30 },
  });
  for (const r of directRestaurants) {
    assert.ok(r.eta_min <= 30, `Restaurant ${r.name} had eta_min=${r.eta_min} > 30`);
  }

  for (const item of res.cart.items) {
    assert.ok(item.unitPrice <= 300);
    assert.equal(item.dietary, 'veg');
  }
});

test('F11: Assistant get_menu returns ALL eligible dishes (never truncated to 6) matching backend count with transparent allergen/ingredient fields', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 300,
  });

  // Check R085 specifically (>6 eligible dishes for veg <= ₹300, <= 30m)
  const backendMenu = getFilteredMenuForUser({
    restaurantId: 'R085',
    user,
    criteria: { maxPrice: 300, maxEtaMin: 30 },
  });
  assert.ok(backendMenu);
  const expectedCount = backendMenu.eligible.length;
  assert.ok(expectedCount > 6, `Expected > 6 eligible dishes at R085, got ${expectedCount}`);

  const res = await executeNaturalLanguageCommand(
    'Show menu for R085 under ₹300 arriving in 30 minutes, I am vegetarian',
    'demo',
    user.id,
    'f11-r085-all-dishes'
  );

  // Every eligible dish ID from backend must appear in the assistant reply (no 6-item cutoff)
  for (const { dish } of backendMenu.eligible) {
    assert.ok(
      res.reply.includes(dish.id),
      `Expected eligible dish ${dish.id} (${dish.name}) in assistant reply (count=${expectedCount})`
    );
  }
  assert.match(res.reply, new RegExp(`${expectedCount} of ${backendMenu.totalDishes}`));
  assert.match(res.reply, /Peanut cross-contamination: Information not available in dataset/i);
  assert.match(res.reply, /Ingredients: Information not available in dataset/i);
  // Must never fabricate "peanut-free"
  assert.equal(/peanut-free/i.test(res.reply), false);
});

test('F12: Switching restaurants in multi-turn chat retains veg, ₹300, ["peanut"], and 30m ETA in get_menu MCP trace', async () => {
  // Start with a nonveg/2000 user profile (like guest) to verify turn restrictions persist across restaurant switches
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sessionId = 'f12-multi-turn-switch';

  // Turn 1: User states veg + ₹300 + no peanuts + 30 minutes
  const turn1 = await executeNaturalLanguageCommand(
    'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian',
    'demo',
    user.id,
    sessionId
  );
  const searchTrace = turn1.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(searchTrace);
  assert.equal(searchTrace.arguments.max_price, 300);
  assert.equal(searchTrace.arguments.diet, 'veg');
  assert.equal(searchTrace.arguments.max_eta_min, 30);
  assert.ok((searchTrace.arguments.exclude_allergens as string[]).includes('peanut'));

  // Turn 2: Explicitly retain the previous search restrictions while switching to R085
  const turn2 = await executeNaturalLanguageCommand(
    'Show menu for R085 and keep the same filters',
    'demo',
    user.id,
    sessionId
  );
  const menuTrace = turn2.toolTraces.find((t) => t.tool === 'get_menu');
  assert.ok(menuTrace, 'Expected get_menu in toolTraces');
  assert.equal(menuTrace.arguments.restaurant_id, 'R085');
  assert.equal(menuTrace.arguments.max_price, 300);
  assert.equal(menuTrace.arguments.diet, 'veg');
  assert.equal(menuTrace.arguments.max_eta_min, 30);
  assert.ok(
    Array.isArray(menuTrace.arguments.exclude_allergens) &&
      menuTrace.arguments.exclude_allergens.includes('peanut'),
    'Expected peanut in get_menu exclude_allergens'
  );

  // Verify backend dishes for R085 exclude all chicken/nonveg, peanut, and > ₹300 dishes
  const r85Backend = getFilteredMenuForUser({
    restaurantId: 'R085',
    user: { ...user, diet: 'veg', allergens: ['peanut'], budget: 300 },
    criteria: { maxPrice: 300, maxEtaMin: 30 },
  });
  assert.ok(r85Backend);
  assert.ok(r85Backend.eligible.length < 25, 'Must never return all 25 dishes when restrictions apply');
  for (const { dish } of r85Backend.eligible) {
    assert.equal(dish.vegType, 'veg');
    assert.equal(/chicken/i.test(dish.name), false);
    assert.ok(dish.price <= 300);
    assert.ok(dish.allergens !== null && !dish.allergens.includes('peanut'));
  }

  // Verify none of the blocked R085 dishes (>300 like ₹341/₹409, chicken, peanut) appear in turn2 reply
  for (const { dish } of r85Backend.blocked) {
    assert.equal(
      turn2.reply.includes(dish.id),
      false,
      `Blocked dish ${dish.id} (${dish.name}, ₹${dish.price}) leaked into reply`
    );
  }

  // Turn 3: Explicitly retain those filters while switching to another restaurant (R001)
  const turn3 = await executeNaturalLanguageCommand(
    'Switch to R001 and keep the same filters',
    'demo',
    user.id,
    sessionId
  );
  const r001Trace = turn3.toolTraces.find((t) => t.tool === 'get_menu');
  assert.ok(r001Trace);
  assert.equal(r001Trace.arguments.restaurant_id, 'R001');
  assert.equal(r001Trace.arguments.max_price, 300);
  assert.equal(r001Trace.arguments.diet, 'veg');
  assert.ok((r001Trace.arguments.exclude_allergens as string[]).includes('peanut'));
});

test('F13: get_menu(R100) -> select Veg Dum Biryani (Large) resolves strictly to D2484 (₹228) in R100, never D0080 (₹343) from R004', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Hyderabad',
    budget: 300,
  });
  const sid = 'f13-r100-d2484';

  // Turn 1: Browse menu for Masala Point 100 (R100)
  const menuRes = await executeNaturalLanguageCommand(
    'Show menu for Masala Point 100',
    'demo',
    user.id,
    sid
  );
  const menuTrace = menuRes.toolTraces.find((t) => t.tool === 'get_menu');
  assert.ok(menuTrace);
  assert.equal(menuTrace.arguments.restaurant_id, 'R100');

  // Turn 2: Select Veg Dum Biryani (Large) without specifying dish ID
  const addRes = await executeNaturalLanguageCommand(
    'Add Veg Dum Biryani (Large) to my cart',
    'demo',
    user.id,
    sid
  );
  const addTrace = addRes.toolTraces.find((t) => t.tool === 'add_to_cart');
  assert.ok(addTrace, 'Expected add_to_cart in toolTraces');
  assert.deepEqual(addTrace.arguments, {
    dish_id: 'D2484',
    quantity: 1,
    replace_cart: false,
    restaurant_id: 'R100',
  });

  assert.equal(addRes.cart.items.length, 1);
  assert.equal(addRes.cart.items[0].itemId, 'D2484');
  assert.equal(addRes.cart.items[0].restaurantId, 'R100');
  assert.equal(addRes.cart.items[0].name, 'Veg Dum Biryani (Large)');
  assert.equal(addRes.cart.subtotal, 228);
});
