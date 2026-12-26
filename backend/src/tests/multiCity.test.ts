import assert from 'node:assert/strict';
import test from 'node:test';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { placeOrderWithConfirmation, previewOrder } from '../services/orderService.js';
import {
  RESTAURANT_MAP,
  getCities,
  getFilteredMenuForUser,
  searchEligibleRestaurantsForUser,
} from '../services/restaurantService.js';

test('Multi-city dataset integrity: 6 cities, 20 restaurants each (120 total, 3,000 dishes)', () => {
  const cities = getCities();
  assert.equal(cities.length, 6);
  assert.equal(RESTAURANTS.length, 120);
  assert.equal(MENU_ITEMS.length, 3000);

  for (const city of cities) {
    const count = RESTAURANTS.filter((r) => r.city === city).length;
    assert.equal(count, 20, `Expected 20 restaurants in ${city}, got ${count}`);
  }
});

test('Every supported city works for search, menu, veg, budget, ETA, cart & order preview (even with stale profile city)', async () => {
  const cities = getCities();
  const deliveryAddresses: Record<string, string> = {
    Bengaluru: 'Indiranagar, Bengaluru', Hyderabad: 'Boduppal, Hyderabad',
    Mumbai: 'Andheri, Mumbai', Delhi: 'Saket, Delhi',
    Chennai: 'Adyar, Chennai', Pune: 'Kothrud, Pune',
  };

  for (const targetCity of cities) {
    // Deliberately pick a DIFFERENT stale profile city to prove explicit city overrides stale profile
    const staleCity = cities.find((c) => c !== targetCity)!;
    const { user } = createEvalUser({
      diet: 'nonveg',
      allergens: [],
      city: staleCity,
      budget: 2000,
    });

    const sid = `multi-city-${targetCity}`;
    const searchRes = await executeNaturalLanguageCommand(
      `Search vegetarian restaurants in ${targetCity} under ₹350 arriving in 45 minutes. Do not add anything to my cart.`,
      'demo',
      user.id,
      sid
    );

    const searchTrace = searchRes.toolTraces.find((t) => t.tool === 'search_restaurants');
    assert.ok(searchTrace, `Expected search_restaurants trace for ${targetCity}`);
    assert.equal(searchTrace.arguments.city, targetCity);
    assert.equal(searchTrace.arguments.diet, 'veg');
    assert.equal(searchTrace.arguments.max_price, 350);
    assert.equal(searchTrace.arguments.max_eta_min, 45);

    // Must respect "Do not add anything to my cart"
    assert.equal(searchRes.toolTraces.some((t) => t.tool === 'add_to_cart'), false);
    assert.equal(searchRes.toolTraces.some((t) => t.tool === 'preview_order'), false);
    assert.equal(searchRes.cart.items.length, 0);

    // Verify returned restaurants belong ONLY to targetCity
    const cityRestaurants = searchEligibleRestaurantsForUser({
      user: { ...user, city: targetCity, diet: 'veg', budget: 350 },
      criteria: { city: targetCity, maxPrice: 350, maxEtaMin: 45 },
    });
    assert.ok(cityRestaurants.length > 0, `Expected eligible restaurants in ${targetCity}`);
    for (const r of cityRestaurants) {
      assert.equal(r.city, targetCity);
      assert.ok(r.eta_min <= 45);
    }

    // Menu, cart & preview_order in targetCity
    const firstRest = cityRestaurants[0];
    const menu = getFilteredMenuForUser({
      restaurantId: firstRest.restaurant_id,
      user: { ...user, city: targetCity, diet: 'veg', budget: 350 },
      criteria: { maxPrice: 350, maxEtaMin: 45 },
    });
    assert.ok(menu && menu.eligible.length > 0);

    const dish = menu.eligible[0].dish;
    const cart = setDishQuantity(dish.id, 1, user.id, false, false, 350, targetCity);
    assert.equal(cart.items.length, 1);

    const prev = previewOrder(user.id, 350, targetCity);
    assert.ok(prev.confirmation_id);

    const order = placeOrderWithConfirmation({
      userId: user.id,
      confirmationId: prev.confirmation_id,
      effectiveBudget: 350,
      activeCity: targetCity,
      deliveryAddress: deliveryAddresses[targetCity],
    });
    assert.equal(order.status, 'PLACED');
  }
});

test('City switching in same conversation & cross-city cart protection', async () => {
  const cities = getCities();
  const cityA = cities[0];
  const cityB = cities[1];

  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: cityA,
    budget: 2000,
  });

  const restA = RESTAURANTS.find((r) => r.isOpen && r.city === cityA)!;
  const dishA = MENU_ITEMS.find((d) => d.restaurantId === restA.id && d.vegType === 'veg')!;

  const restB = RESTAURANTS.find((r) => r.isOpen && r.city === cityB)!;
  const dishB = MENU_ITEMS.find((d) => d.restaurantId === restB.id && d.vegType === 'veg')!;

  // Add item from City A
  setDishQuantity(dishA.id, 1, user.id, false, false, 2000, cityA);
  assert.equal(getCartSummary(user.id).restaurantId, restA.id);

  // Attempting to add item from City B without replaceCart asks to clear and replace
  assert.throws(
    () => setDishQuantity(dishB.id, 1, user.id, false, false, 2000, cityB, false),
    /clear and replace your cart/i
  );
  // Old cart preserved
  assert.equal(getCartSummary(user.id).restaurantId, restA.id);

  // With replaceCart=true, switches cleanly to City B
  const replaced = setDishQuantity(dishB.id, 1, user.id, false, false, 2000, cityB, true);
  assert.equal(replaced.restaurantId, restB.id);
  assert.equal(RESTAURANT_MAP.get(replaced.restaurantId!)?.city, cityB);

  // Same-conversation switch via AI Assistant
  const sid = 'city-switch-convo';
  const t1 = await executeNaturalLanguageCommand(`Find vegetarian restaurants in ${cityA}`, 'demo', user.id, sid);
  assert.equal(t1.toolTraces.find((t) => t.tool === 'search_restaurants')?.arguments.city, cityA);

  const t2 = await executeNaturalLanguageCommand(`Now search vegetarian restaurants in ${cityB}`, 'demo', user.id, sid);
  assert.equal(t2.toolTraces.find((t) => t.tool === 'search_restaurants')?.arguments.city, cityB);
});

test('Unsupported city asks user to pick a supported city instead of defaulting to Bengaluru', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 500,
  });

  const res = await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Jaipur',
    'demo',
    user.id,
    'unsupported-city'
  );
  assert.equal(res.askedClarifyingQuestion, true);
  assert.equal(res.toolTraces.length, 0);
  assert.match(res.reply, /supported cities/i);
  assert.match(res.reply, /Hyderabad/i);
});

test('Regression: "Find vegetarian restaurants in Hyderabad under ₹300." uses city="Hyderabad", returns Hyderabad only, and performs no cart actions', async () => {
  // User has default Bengaluru profile
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const res = await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Hyderabad under ₹300.',
    'demo',
    user.id,
    'regression-hyd-300'
  );

  const searchTrace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(searchTrace, 'Expected search_restaurants in MCP toolTraces');
  assert.equal(searchTrace.arguments.city, 'Hyderabad');
  assert.equal(searchTrace.arguments.max_price, 300);
  assert.equal(searchTrace.arguments.diet, 'veg');

  // Verify NO cart actions
  assert.equal(res.toolTraces.some((t) => t.tool === 'add_to_cart'), false);
  assert.equal(res.toolTraces.some((t) => t.tool === 'preview_order'), false);
  assert.equal(res.toolTraces.some((t) => t.tool === 'place_order'), false);
  assert.equal(res.cart.items.length, 0);

  // Verify reply lists ONLY Hyderabad restaurants and NO Bengaluru restaurants
  assert.match(res.reply, /Restaurants in \*\*Hyderabad\*\*/);
  const bengaluruNames = RESTAURANTS.filter((r) => r.city === 'Bengaluru').map((r) => r.name);
  for (const bName of bengaluruNames) {
    assert.equal(res.reply.includes(bName), false, `Bengaluru restaurant ${bName} leaked into Hyderabad reply`);
  }
});

test('Same-conversation sequential switch across ALL 6 dataset cities', async () => {
  const cities = getCities();
  assert.equal(cities.length, 6);

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: cities[0],
    budget: 2000,
  });
  const sid = 'all-6-cities-sequential';

  // Start with Hyderabad then Bengaluru then all remaining cities from dataset
  const ordered = [
    ...cities.filter((c) => c === 'Hyderabad'),
    ...cities.filter((c) => c === 'Bengaluru'),
    ...cities.filter((c) => c !== 'Hyderabad' && c !== 'Bengaluru'),
  ];

  for (let i = 0; i < ordered.length; i++) {
    const targetCity = ordered[i];
    const prompt =
      i === 0
        ? `Find vegetarian restaurants in ${targetCity} under ₹300.`
        : `Now search in ${targetCity}.`;

    const res = await executeNaturalLanguageCommand(prompt, 'demo', user.id, sid);
    const trace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
    assert.ok(trace, `Expected search_restaurants trace for ${targetCity}`);
    assert.equal(trace.arguments.city, targetCity);
    assert.equal(res.toolTraces.some((t) => t.tool === 'add_to_cart'), false);

    // Ensure reply header matches targetCity and no other city's restaurants appear
    assert.match(res.reply, new RegExp(`Restaurants in \\*\\*${targetCity}\\*\\*`));
    const otherNames = RESTAURANTS.filter((r) => r.city !== targetCity).map((r) => r.name);
    for (const oName of otherNames) {
      assert.equal(res.reply.includes(oName), false, `Non-${targetCity} restaurant ${oName} leaked into ${targetCity} reply`);
    }
  }
});

test('Complete ordering workflow city sync: Bengaluru profile -> Hyderabad R100 D2484 (₹228) -> preview -> checkout address validation', async () => {
  // 1. Active profile city is Bengaluru
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 300,
  });
  const sid = 'sync-blr-to-hyd-checkout';

  // 2. Search Hyderabad -> 3. Select Masala Point 100 (R100) -> 4. Add D2484 (₹228)
  await executeNaturalLanguageCommand('Find vegetarian restaurants in Hyderabad under ₹300.', 'demo', user.id, sid);
  await executeNaturalLanguageCommand('Show menu for Masala Point 100', 'demo', user.id, sid);
  const addRes = await executeNaturalLanguageCommand('Add Veg Dum Biryani (Large) to my cart', 'demo', user.id, sid);

  assert.equal(addRes.cart.restaurantId, 'R100');
  assert.equal(addRes.cart.restaurantCity, 'Hyderabad');
  assert.equal(addRes.cart.items[0].itemId, 'D2484');
  assert.equal(addRes.cart.subtotal, 228);

  // 5. Preview recognizes Hyderabad as transaction city (never shows "outside your city (Bengaluru)")
  const preview = previewOrder(user.id, 300);
  assert.equal(preview.transaction_city, 'Hyderabad');
  assert.ok(preview.confirmation_id);

  // 6. Checkout with a Bengaluru delivery address is rejected for delivery-area mismatch (NOT false restaurant city mismatch)
  assert.throws(
    () =>
      placeOrderWithConfirmation({
        userId: user.id,
        confirmationId: preview.confirmation_id,
        deliveryAddress: 'Indiranagar, Bengaluru',
      }),
    /Delivery address "Indiranagar, Bengaluru" is in Bengaluru, but your order is from Hyderabad/i
  );

  // 7. Checkout with a valid Hyderabad delivery address succeeds without mutating saved Bengaluru profile
  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: preview.confirmation_id,
    deliveryAddress: 'Banjara Hills, Hyderabad',
  });
  assert.equal(order.status, 'PLACED');
  assert.equal(order.deliveryAddress, 'Banjara Hills, Hyderabad');
  assert.equal(order.total, 228);
});

test('Bengaluru workflow continues to work end-to-end with Bengaluru address', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 350,
  });
  const sid = 'sync-blr-standalone';

  const searchRes = await executeNaturalLanguageCommand('Find vegetarian restaurants in Bengaluru under ₹350.', 'demo', user.id, sid);
  assert.equal(searchRes.toolTraces[0].arguments.city, 'Bengaluru');

  const menuRes = await executeNaturalLanguageCommand('Show menu for R001', 'demo', user.id, sid);
  assert.equal(menuRes.toolTraces[0].arguments.restaurant_id, 'R001');

  const addRes = await executeNaturalLanguageCommand('Add D0005 to my cart', 'demo', user.id, sid);
  assert.equal(addRes.cart.restaurantCity, 'Bengaluru');

  const preview = previewOrder(user.id, 350);
  assert.equal(preview.transaction_city, 'Bengaluru');

  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: preview.confirmation_id,
    deliveryAddress: 'Indiranagar, Bengaluru',
  });
  assert.equal(order.status, 'PLACED');
});
