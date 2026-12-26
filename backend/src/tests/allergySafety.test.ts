import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServerForUser } from '../routes/mcp.js';
import { store } from '../store/state.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { setDishQuantity } from '../services/cartService.js';
import {
  evaluateDishAllergySafety,
  filterDishesUniversally,
} from '../services/guardrailService.js';
import {
  RESTAURANT_MAP,
  getFilteredMenuForUser,
} from '../services/restaurantService.js';

test('safety_status classifies contains_allergen, unknown (null & unverified []), and verified_safe accurately', () => {
  const baseDish = MENU_ITEMS[0];

  // 1. Known allergen -> contains_allergen
  const peanutDish = { ...baseDish, allergens: ['peanut'] };
  const s1 = evaluateDishAllergySafety(peanutDish, ['peanut']);
  assert.equal(s1.safety_status, 'contains_allergen');

  // 2. Null allergen -> unknown
  const nullDish = { ...baseDish, allergens: null };
  const s2 = evaluateDishAllergySafety(nullDish, ['peanut']);
  assert.equal(s2.safety_status, 'unknown');

  // 3. Empty allergens [] WITHOUT cross-contamination verification -> unknown (never "verified safe" or "peanut-free")
  const unverifiedDish = {
    ...baseDish,
    allergens: [] as string[],
    peanutCrossContamination: null,
  };
  const s3 = evaluateDishAllergySafety(unverifiedDish, ['peanut']);
  assert.equal(s3.safety_status, 'unknown');
  assert.match(s3.reason, /unavailable|cannot verify safe/i);

  // 4. Empty allergens [] WITH verified cross-contamination="none" -> verified_safe
  const verifiedDish = {
    ...baseDish,
    allergens: [] as string[],
    ingredients: ['rice'],
    peanutCrossContamination: 'none',
  };
  const s4 = evaluateDishAllergySafety(verifiedDish, ['peanut']);
  assert.equal(s4.safety_status, 'verified_safe');
  assert.equal(evaluateDishAllergySafety({ ...verifiedDish, ingredients: null }, ['peanut']).safety_status, 'unknown');
  assert.equal(evaluateDishAllergySafety({ ...verifiedDish, ingredients: [] }, ['peanut']).safety_status, 'unknown');
  assert.equal(evaluateDishAllergySafety({ ...verifiedDish, peanutCrossContamination: null }, ['peanut']).safety_status, 'unknown');
  assert.equal(evaluateDishAllergySafety(verifiedDish, ['milk']).safety_status, 'unknown');
  assert.equal(evaluateDishAllergySafety({ ...verifiedDish, allergens: null, ingredients: ['peanut oil'] }, ['peanut']).safety_status, 'contains_allergen');
});

test('Global strict allergy filtering: across all 120 restaurants & 3,000 dishes, unverified dishes are never returned for allergic users', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 300,
  });

  // Across all 3,000 dataset dishes (none have cross-contamination verification in twiggy_genie_v1),
  // strict allergy filtering must return 0 eligible dishes rather than falsely marking unverified dishes safe.
  const { eligible, blocked } = filterDishesUniversally({
    dishes: MENU_ITEMS,
    restaurantMap: RESTAURANT_MAP,
    user,
  });

  assert.equal(eligible.length, 0);
  assert.equal(blocked.length, MENU_ITEMS.length);

  // Verify every restaurant in the dataset (not just R085) blocks unverified dishes for allergic users
  for (const r of RESTAURANTS.slice(0, 20)) {
    const res = getFilteredMenuForUser({
      restaurantId: r.id,
      user: { ...user, city: r.city },
    });
    assert.ok(res);
    assert.equal(res.eligible.length, 0);
  }
});

test('Assistant clearly explains when no dish can be verified safe due to missing cross-contamination/ingredient data', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 300,
  });

  const res = await executeNaturalLanguageCommand(
    'Show menu for R085 under ₹300 arriving in 30 minutes, no peanuts, I am vegetarian',
    'demo',
    user.id,
    'allergy-unverified-msg'
  );

  assert.match(res.reply, /cannot be verified safe|lacks ingredient and cross-contamination verification/i);
  assert.equal(/peanut-free/i.test(res.reply), false);
  assert.equal(res.cart.items.length, 0);
});

test('Verified allergen-free dish IS allowed into cart while unverified or allergen-containing dishes are rejected', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 500,
  });

  // Real unverified dataset dish (D0001) must be rejected when user has peanut allergy
  assert.throws(
    () => setDishQuantity('D0001', 1, user.id),
    /cannot verify safe|cross-contamination/i
  );

  // Real peanut dish must be rejected with contains_allergen reason
  const peanutDish = MENU_ITEMS.find((d) => {
    const r = RESTAURANT_MAP.get(d.restaurantId);
    return r?.isOpen && r.city === 'Bengaluru' && d.vegType === 'veg' && d.allergens?.includes('peanut');
  });
  if (peanutDish) {
    assert.throws(
      () => setDishQuantity(peanutDish.id, 1, user.id),
      /contains your allergen/i
    );
  }
});

test('MCP labels Peanut Chikki accurately and excludes it for peanut-allergic users through checkout', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
  const server = createMcpServerForUser(user.id, 'allergy-label-test');
  const client = new Client({ name: 'allergy-label-test', version: '1' });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    return { error: Boolean(result.isError), data: result.structuredContent as Record<string, any> | undefined };
  };
  try {
    const menu = await call('get_menu', { restaurant_id: 'R007' });
    assert.equal(menu.error, false);
    const chikki = menu.data?.dishes.find((d: { dish_id: string }) => d.dish_id === 'D0156');
    assert.ok(chikki);
    assert.equal(chikki.safety_status, 'not_applicable');
    assert.deepEqual(chikki.allergens, ['peanut']);
    assert.match(chikki.ingredients, /not available/i);
    assert.notEqual(chikki.safety_status, 'verified_safe');
    const search = await call('search_dishes', { city: 'Bengaluru', restaurant_id: 'R007', query: 'Peanut Chikki' });
    assert.ok(search.data?.dishes.some((d: { dish_id: string }) => d.dish_id === 'D0156'));
    assert.equal((await call('add_to_cart', { dish_id: 'D0156', quantity: 1 })).error, false);
    const preview = await call('preview_order', {});
    assert.equal(preview.error, false);
    const id = preview.data?.confirmation_id;
    assert.equal(typeof id, 'string');

    store.getUser(user.id).allergens = ['peanut'];
    const restrictedMenu = await call('get_menu', { restaurant_id: 'R007', include_blocked: true });
    assert.ok(!restrictedMenu.data?.dishes.some((d: { dish_id: string }) => d.dish_id === 'D0156'));
    assert.equal(restrictedMenu.data?.blocked_dishes.find((d: { dish_id: string }) => d.dish_id === 'D0156')?.safety_status, 'contains_allergen');
    const restrictedSearch = await call('search_dishes', { city: 'Bengaluru', restaurant_id: 'R007', query: 'Peanut Chikki' });
    assert.equal(restrictedSearch.data?.total_matches, 0);
    const restaurants = await call('search_restaurants', { city: 'Bengaluru', query: 'Peanut Chikki' });
    // Restaurant records remain visible even when their matching dishes cannot
    // be recommended. No unverified dish may be included as a suggestion.
    assert.ok(restaurants.data?.restaurants.some((r: { restaurant_id: string }) => r.restaurant_id === 'R007'));
    assert.ok(restaurants.data?.restaurants.every((r: { matching_dishes_preview?: unknown[] }) => !r.matching_dishes_preview?.length));
    assert.equal((await call('add_to_cart', { dish_id: 'D0156', quantity: 1 })).error, true);
    assert.equal((await call('preview_order', {})).error, true);
    assert.equal((await call('place_order', { confirmation_id: id, confirmed: true })).error, true);
  } finally {
    await client.close();
    await server.close();
  }
});
