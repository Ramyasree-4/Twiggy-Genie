import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary } from '../services/cartService.js';
import { setDishQuantity } from '../services/cartService.js';
import { MENU_ITEMS } from '../data/dataset.js';
import { getCities, getMenuItemById, getRestaurantById } from '../services/restaurantService.js';

test('Case 1: When user does not specify a budget, max_price is NOT sent as 2000 or any default limit', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find restaurants in Hyderabad',
    'demo',
    user.id,
    `ip-1-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(trace, 'Expected search_restaurants trace');
  assert.equal('max_price' in trace.arguments, false, 'max_price must be omitted when no budget specified');
});

test('Case 2: Unspecified diet uses the authenticated profile', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find Chinese restaurants in Chennai',
    'demo',
    user.id,
    `ip-2-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(trace, 'Expected search_restaurants trace');
  assert.equal(trace.arguments.diet, 'nonveg');

  // If authenticated profile REQUIRES veg, diet="veg" MUST still be enforced
  const { user: vegUser } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Chennai',
    budget: 2000,
  });
  const vegRes = await executeNaturalLanguageCommand(
    'Find Chinese restaurants in Chennai',
    'demo',
    vegUser.id,
    `ip-2v-${vegUser.id}`
  );
  const vegTrace = vegRes.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.equal(vegTrace?.arguments.diet, 'veg', 'Authenticated veg profile must still enforce diet="veg"');
});

test('Case 3: Asking to list the six supported cities returns exact dataset cities without calling search_restaurants', async () => {
  const datasetCities = getCities();
  assert.equal(datasetCities.length, 6);

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'List the six supported cities',
    'demo',
    user.id,
    `ip-3-${user.id}`
  );
  assert.equal(res.toolTraces.length, 0, 'Must NOT call search_restaurants for listing supported cities');
  for (const city of datasetCities) {
    assert.ok(res.reply.includes(city), `Expected reply to include dataset city "${city}"`);
  }
});

test('Case 4: General information request ("What cuisines are available?" / "What can you do?") never triggers search_restaurants', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const cRes = await executeNaturalLanguageCommand(
    'What cuisines are available?',
    'demo',
    user.id,
    `ip-4c-${user.id}`
  );
  assert.equal(cRes.toolTraces.length, 0, 'Listing cuisines must not call search_restaurants');

  const hRes = await executeNaturalLanguageCommand(
    'What can you do?',
    'demo',
    user.id,
    `ip-4h-${user.id}`
  );
  assert.equal(hRes.toolTraces.length, 0, 'General help must not call search_restaurants');
});

test('Case 5: Use profile diet without inventing other filters', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Mumbai',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Show restaurants in Mumbai',
    'demo',
    user.id,
    `ip-5-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
  assert.ok(trace);
  assert.deepEqual(trace.arguments, { city: 'Mumbai', diet: 'nonveg' });
});

test('Case 6: Preserves explicit city, budget, and diet without inferring cuisine from a dish name', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find vegetarian Biryani in Hyderabad under ₹300',
    'demo',
    user.id,
    `ip-6-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.cuisine, undefined);
  assert.equal(trace.arguments.max_price, 300);
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(trace.arguments.price_comparison, 'lt');
  assert.equal(trace.arguments.query, 'biryani');
  assert.equal(
    res.toolTraces.some((item) => item.tool === 'search_restaurants'),
    false,
    'Dish discovery must not be routed through restaurant search'
  );
});

test('Dish discovery verbs route food items to search_dishes with filters and no cart mutation', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Pune',
    budget: 2000,
  });
  const cartBefore = getCartSummary(user.id);
  const response = await executeNaturalLanguageCommand(
    'Recommend exactly 2 vegetarian food items below ₹300 in Hyderabad. Do not add anything to my cart.',
    'openai',
    user.id,
    `dish-discovery-intent-${user.id}`
  );

  assert.equal(response.providerUsed, 'demo');
  assert.deepEqual(response.toolTraces.map((trace) => trace.tool), ['search_dishes']);
  const trace = response.toolTraces[0];
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(trace.arguments.max_price, 300);
  assert.equal(trace.arguments.price_comparison, 'lt');
  assert.equal(trace.arguments.limit, 2);

  const result = trace.result as {
    city: string;
    total_matches: number;
    dishes: Array<{
      dish_id: string;
      name: string;
      restaurant_name: string;
      restaurant_id: string;
      city: string;
      price: number;
      spice_level: number;
    }>;
  };
  assert.equal(result.city, 'Hyderabad');
  assert.ok(result.total_matches >= 2);
  assert.equal(result.dishes.length, 2);
  for (const dish of result.dishes) {
    const source = getMenuItemById(dish.dish_id);
    assert.ok(source);
    assert.equal(dish.name, source.item.name);
    assert.equal(dish.restaurant_name, source.restaurant.name);
    assert.equal(dish.restaurant_id, source.restaurant.id);
    assert.equal(dish.city, source.restaurant.city);
    assert.equal(dish.price, source.item.price);
    assert.ok(dish.price < 300);
    assert.equal(dish.spice_level, source.item.spiceLevel);
    assert.ok(response.reply.includes(dish.dish_id));
    assert.ok(response.reply.includes(dish.name));
    assert.ok(response.reply.includes(dish.restaurant_name));
    assert.ok(response.reply.includes(`₹${dish.price}`));
  }
  assert.deepEqual(response.cart, cartBefore);

  for (const [index, command] of [
    'Search exactly 2 vegetarian food items below ₹300 in Hyderabad.',
    'List exactly 2 vegetarian food items below ₹300 in Hyderabad.',
  ].entries()) {
    const verbResponse = await executeNaturalLanguageCommand(
      command,
      'openai',
      user.id,
      `dish-discovery-verb-${index}-${user.id}`
    );
    assert.deepEqual(verbResponse.toolTraces.map((item) => item.tool), ['search_dishes']);
    assert.equal(verbResponse.toolTraces[0].arguments.city, 'Hyderabad');
    assert.equal(verbResponse.toolTraces[0].arguments.diet, 'veg');
    assert.equal(verbResponse.toolTraces[0].arguments.max_price, 300);
    assert.equal(verbResponse.toolTraces[0].arguments.limit, 2);
    assert.deepEqual(verbResponse.cart.items, cartBefore.items);
  }

  const { user: allergicUser } = createEvalUser({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Pune',
    budget: 2000,
  });
  const allergyCartBefore = getCartSummary(allergicUser.id);
  const allergyResponse = await executeNaturalLanguageCommand(
    'Find vegetarian food items with no peanuts under ₹300 in Hyderabad.',
    'demo',
    allergicUser.id,
    `dish-discovery-allergy-${allergicUser.id}`
  );
  assert.deepEqual(allergyResponse.toolTraces.map((item) => item.tool), ['search_dishes']);
  const allergyTrace = allergyResponse.toolTraces[0];
  assert.equal(allergyTrace.arguments.city, 'Hyderabad');
  assert.equal(allergyTrace.arguments.diet, 'veg');
  assert.equal(allergyTrace.arguments.max_price, 300);
  assert.deepEqual(allergyTrace.arguments.exclude_allergens, ['peanut']);
  assert.equal((allergyTrace.result as { dishes: unknown[] }).dishes.length, 0);
  assert.match(
    (allergyTrace.result as { verification_notice?: string }).verification_notice || '',
    /safety cannot be confirmed/i
  );
  assert.deepEqual(allergyResponse.cart.items, allergyCartBefore.items);
  assert.equal(
    allergyResponse.toolTraces.some((item) =>
      ['search_restaurants', 'add_to_cart', 'view_cart', 'preview_order', 'place_order'].includes(item.tool)
    ),
    false
  );
});

test('Explicit Biryani restaurant discovery uses search_restaurants and never adds to cart', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Pune',
    budget: 2000,
  });
  const cartBefore = getCartSummary(user.id);
  const response = await executeNaturalLanguageCommand(
    'Find exactly 2 Biryani restaurants in Hyderabad.',
    'demo',
    user.id,
    `restaurant-discovery-intent-${user.id}`
  );

  assert.equal(response.providerUsed, 'demo');
  assert.deepEqual(response.toolTraces.map((trace) => trace.tool), ['search_restaurants']);
  const trace = response.toolTraces[0];
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.limit, 2);
  const result = trace.result as {
    restaurants: Array<{ restaurant_id: string; name: string; city: string }>;
  };
  assert.equal(result.restaurants.length, 2);
  for (const restaurant of result.restaurants) {
    assert.ok(restaurant.restaurant_id);
    assert.ok(restaurant.name);
    assert.equal(restaurant.city, 'Hyderabad');
  }
  assert.deepEqual(response.cart, cartBefore);
  assert.equal(
    response.toolTraces.some((item) =>
      ['search_dishes', 'add_to_cart', 'view_cart', 'preview_order', 'place_order'].includes(item.tool)
    ),
    false
  );
});

test('A menu request without a restaurant asks for clarification instead of searching', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const response = await executeNaturalLanguageCommand(
    'Show me the menu. Do not add anything to my cart.',
    'demo',
    user.id,
    `menu-needs-restaurant-${user.id}`
  );
  assert.equal(response.askedClarifyingQuestion, true);
  assert.deepEqual(response.toolTraces, []);
  assert.equal(response.cart.items.length, 0);
});

test('Named restaurant menu request replaces stale search routing and temporary filters', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sessionId = `named-menu-${user.id}`;

  const previousSearch = await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Hyderabad under ₹300',
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(
    previousSearch.toolTraces.map((trace) => trace.tool),
    ['search_restaurants']
  );
  assert.equal(previousSearch.toolTraces[0].arguments.max_price, 300);
  assert.equal(previousSearch.toolTraces[0].arguments.diet, 'veg');

  const menu = await executeNaturalLanguageCommand(
    'Show the complete menu for Tiffin Hub 10 in Hyderabad. Do not add anything to my cart.',
    'openai',
    user.id,
    sessionId
  );

  assert.deepEqual(menu.toolTraces.map((trace) => trace.tool), ['get_menu']);
  assert.deepEqual(menu.toolTraces[0].arguments, {
    restaurant_id: 'R010',
    city: 'Hyderabad',
  });
  assert.equal(menu.cart.items.length, 0, 'Menu lookup must not modify the cart');

  const restaurant = getRestaurantById('R010');
  assert.equal(restaurant?.name, 'Tiffin Hub 10');
  assert.equal(restaurant?.city, 'Hyderabad');
  const expectedDishIds = MENU_ITEMS
    .filter((dish) => dish.restaurantId === 'R010')
    .map((dish) => dish.id)
    .sort();
  const returnedDishIds = menu.reply.match(/\(D\d+\)/g)?.map((id) => id.slice(1, -1)).sort() || [];
  assert.equal(expectedDishIds.length, 25);
  assert.deepEqual(returnedDishIds, expectedDishIds, 'Must display the complete R010 menu only');
  assert.equal(
    MENU_ITEMS.filter((dish) => dish.restaurantId === 'R010' && dish.vegType === 'nonveg').length > 0,
    true,
    'Fixture should include non-vegetarian dishes, proving the previous temporary veg filter was cleared'
  );
});

test('Saved vegetarian diet filters the menu and remains enforced when adding to cart', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Hyderabad',
    budget: 2000,
  });

  const menu = await executeNaturalLanguageCommand(
    'Show the complete menu for Tiffin Hub 10 in Hyderabad. Do not add anything to my cart.',
    'demo',
    user.id,
    `named-menu-veg-${user.id}`
  );

  assert.deepEqual(menu.toolTraces.map((trace) => trace.tool), ['get_menu']);
  assert.equal(menu.toolTraces[0].arguments.diet, 'veg');
  const returnedDishIds = menu.reply.match(/\(D\d+\)/g)?.map((id) => id.slice(1, -1)) || [];
  assert.equal(returnedDishIds.length, MENU_ITEMS.filter(d => d.restaurantId === 'R010' && d.vegType === 'veg').length);
  const filtered = await executeNaturalLanguageCommand('Show vegetarian menu for R010 in Hyderabad', 'demo', user.id, 'filtered-menu');
  const dishes = (filtered.toolTraces[0].result as { dishes: Array<{ dish_id: string }> }).dishes;
  assert.ok(dishes.length > 0);
  assert.ok(
    dishes.every(({ dish_id }) => MENU_ITEMS.find((dish) => dish.id === dish_id)?.vegType === 'veg'),
    'Explicit vegetarian filters must be applied'
  );
  const nonveg = MENU_ITEMS.find(d => d.restaurantId === 'R010' && d.vegType === 'nonveg')!;
  assert.throws(() => setDishQuantity(nonveg.id, 1, user.id), /dietary preference/i);
});

test('Exact dish search applies the current-turn budget and never adds or substitutes another dish', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sessionId = `exact-masala-budget-${user.id}`;

  await executeNaturalLanguageCommand(
    'Find restaurants in Bengaluru under ₹250',
    'demo',
    user.id,
    sessionId
  );
  const search = await executeNaturalLanguageCommand(
    'Find Masala Dosa in Bengaluru under ₹250. Show matching dishes only. Do not add anything to my cart.',
    'openai',
    user.id,
    sessionId
  );

  assert.deepEqual(search.toolTraces.map((trace) => trace.tool), ['search_dishes']);
  assert.equal(search.toolTraces[0].arguments.city, 'Bengaluru');
  assert.equal(search.toolTraces[0].arguments.max_price, 250);
  assert.equal(search.toolTraces[0].arguments.query, 'masala dosa');
  assert.match(search.reply, /0 (?:matching|found)|no open restaurants/i);
  assert.doesNotMatch(search.reply, /Mysore Masala Dosa|Masala Dosa \(/i);
  assert.equal(search.cart.items.length, 0);
});

test('A fresh exact-dish search does not silently inherit a previous temporary budget', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sessionId = `exact-masala-reset-${user.id}`;

  await executeNaturalLanguageCommand(
    'Find restaurants in Bengaluru under ₹250',
    'demo',
    user.id,
    sessionId
  );
  const search = await executeNaturalLanguageCommand(
    'Find Masala Dosa in Bengaluru. Show matching dishes only. Do not add anything to my cart.',
    'demo',
    user.id,
    sessionId
  );

  assert.deepEqual(search.toolTraces.map((trace) => trace.tool), ['search_dishes']);
  assert.equal(search.toolTraces[0].arguments.max_price, undefined);
  assert.equal(search.toolTraces[0].arguments.query, 'masala dosa');
  assert.match(search.reply, /\(D0008\)/);
  assert.match(search.reply, /₹286\.00/);
  assert.equal(search.cart.items.length, 0);
});

test('Restaurant-specific ambiguous add reads only that menu and waits for a variant choice', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sessionId = `restaurant-specific-add-${user.id}`;

  await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Hyderabad under ₹300',
    'demo',
    user.id,
    sessionId
  );
  const ambiguous = await executeNaturalLanguageCommand(
    'Add 2 Masala Dosa to my cart from Tiffin Hub 10 in Hyderabad. Do not preview the order yet.',
    'openai',
    user.id,
    sessionId
  );

  assert.deepEqual(ambiguous.toolTraces.map((trace) => trace.tool), ['get_menu']);
  assert.deepEqual(ambiguous.toolTraces[0].arguments, {
    restaurant_id: 'R010',
    city: 'Hyderabad',
  });
  assert.match(ambiguous.reply, /Please specify the dish ID or full menu name/);
  assert.match(ambiguous.reply, /Masala Dosa/);
  assert.equal(ambiguous.cart.items.length, 0);

  const selected = await executeNaturalLanguageCommand(
    'Add 2 Masala Dosa (Regular) to my cart from Tiffin Hub 10 in Hyderabad. Do not preview the order yet.',
    'openai',
    user.id,
    sessionId
  );
  assert.deepEqual(
    selected.toolTraces.map((trace) => trace.tool),
    ['get_menu', 'add_to_cart']
  );
  assert.equal(selected.toolTraces[1].arguments.dish_id, 'D0250');
  assert.equal(selected.toolTraces[1].arguments.restaurant_id, 'R010');
  assert.equal(selected.toolTraces[1].arguments.quantity, 2);
  assert.deepEqual(
    selected.toolTraces.map((trace) => trace.tool).filter((tool) =>
      ['search_restaurants', 'preview_order', 'place_order'].includes(tool)
    ),
    []
  );
  assert.equal(selected.cart.items.length, 1);
  assert.equal(selected.cart.items[0].itemId, 'D0250');
  assert.equal(selected.cart.items[0].restaurantId, 'R010');
  assert.equal(selected.cart.items[0].quantity, 2);
});
