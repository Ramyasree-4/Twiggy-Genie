import assert from 'node:assert/strict';
import test from 'node:test';
import { DATASET_STATUS, MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { createEvalUser } from '../services/authService.js';
import { setDishQuantity } from '../services/cartService.js';
import {
  computeEtaMinutes,
  filterDishesUniversally,
  isDietCompatible,
  normalizeAllergen,
} from '../services/guardrailService.js';
import {
  RESTAURANT_MAP,
  browseMenu,
  getMenuItemById,
  getFilteredMenuForUser,
  searchMenuItems,
  searchEligibleRestaurantsForUser,
} from '../services/restaurantService.js';
import { DietProfile } from '../types/index.js';

test('Dataset sanity: 120 restaurants and 3,000 dishes loaded intact', () => {
  assert.equal(RESTAURANTS.length, 120);
  assert.equal(MENU_ITEMS.length, 3000);
});

test('Dataset integrity: IDs, city coverage, relationships, and business fields are valid', () => {
  assert.equal(DATASET_STATUS.loaded, true);
  assert.deepEqual(DATASET_STATUS.cities.slice().sort(), [
    'Bengaluru',
    'Chennai',
    'Delhi',
    'Hyderabad',
    'Mumbai',
    'Pune',
  ]);
  assert.equal(new Set(RESTAURANTS.map((restaurant) => restaurant.id)).size, 120);
  assert.equal(new Set(MENU_ITEMS.map((dish) => dish.id)).size, 3000);

  const restaurantIds = new Set(RESTAURANTS.map((restaurant) => restaurant.id));
  const cityCounts = new Map<string, number>();
  const dishCounts = new Map<string, number>();
  for (const restaurant of RESTAURANTS) {
    cityCounts.set(restaurant.city, (cityCounts.get(restaurant.city) || 0) + 1);
    assert.match(restaurant.id, /^R\d{3}$/);
    assert.ok(restaurant.name.trim().length > 0);
    assert.ok(restaurant.cuisine.trim().length > 0);
    assert.ok(Number.isFinite(restaurant.rating) && restaurant.rating >= 0 && restaurant.rating <= 5);
    assert.ok(Number.isFinite(restaurant.lat) && Number.isFinite(restaurant.lng));
  }
  assert.ok(Array.from(cityCounts.values()).every((count) => count === 20));

  for (const dish of MENU_ITEMS) {
    dishCounts.set(dish.restaurantId, (dishCounts.get(dish.restaurantId) || 0) + 1);
    assert.match(dish.id, /^D\d{4}$/);
    assert.ok(restaurantIds.has(dish.restaurantId), `Orphan dish ${dish.id}`);
    assert.ok(dish.name.trim().length > 0);
    assert.ok(['veg', 'egg', 'nonveg'].includes(dish.vegType));
    assert.equal(typeof dish.jainFriendly, 'boolean');
    assert.ok(dish.spiceLevel >= 0 && dish.spiceLevel <= 5);
    assert.ok(Number.isFinite(dish.price) && dish.price > 0);
    assert.ok(Number.isFinite(dish.prepTimeMinutes) && dish.prepTimeMinutes > 0);
    assert.ok(Number.isFinite(dish.rating) && dish.rating >= 0 && dish.rating <= 5);
    assert.ok(dish.allergens === null || Array.isArray(dish.allergens));
  }
  assert.ok(Array.from(dishCounts.values()).every((count) => count === 25));
});

test('Real dish searches preserve source IDs, fields, and restaurant-city joins in all six cities', () => {
  const examples = [
    {
      city: 'Hyderabad',
      dishId: 'D0076',
      name: 'Paneer Biryani',
      restaurantId: 'R004',
      restaurantName: 'Royal Corner 4',
      price: 343,
      spiceLevel: 2,
      vegType: 'veg',
      allergens: ['dairy', 'tree_nut'],
    },
    {
      city: 'Bengaluru',
      dishId: 'D0001',
      name: 'Mysore Masala Dosa',
      restaurantId: 'R001',
      restaurantName: 'Chaat Hub 1',
      price: 343,
      spiceLevel: 4,
      vegType: 'veg',
      allergens: [],
    },
    {
      city: 'Chennai',
      dishId: 'D0126',
      name: 'Sprouts Chaat',
      restaurantId: 'R006',
      restaurantName: 'Sweet House 6',
      price: 405,
      spiceLevel: 3,
      vegType: 'veg',
      allergens: [],
    },
    {
      city: 'Delhi',
      dishId: 'D0051',
      name: 'Veg Manchurian',
      restaurantId: 'R003',
      restaurantName: 'Royal Point 3',
      price: 231,
      spiceLevel: 2,
      vegType: 'veg',
      allergens: ['gluten', 'soy'],
    },
    {
      city: 'Mumbai',
      dishId: 'D0026',
      name: 'Chettinad Chicken',
      restaurantId: 'R002',
      restaurantName: 'Dosa Express 2',
      price: 272,
      spiceLevel: 4,
      vegType: 'nonveg',
      allergens: [],
    },
    {
      city: 'Pune',
      dishId: 'D0101',
      name: 'Pav Bhaji',
      restaurantId: 'R005',
      restaurantName: 'Tadka Junction 5',
      price: 143,
      spiceLevel: 4,
      vegType: 'veg',
      allergens: ['gluten', 'dairy'],
    },
  ] as const;

  for (const expected of examples) {
    const searchResult = searchMenuItems(expected.name).find(
      (dish) => dish.id === expected.dishId
    );
    assert.ok(searchResult, `Search should return ${expected.dishId} in ${expected.city}`);

    const located = getMenuItemById(expected.dishId);
    assert.ok(located, `Expected ${expected.dishId} to resolve to its restaurant`);
    assert.equal(searchResult.restaurantId, expected.restaurantId);
    assert.equal(searchResult.name, expected.name);
    assert.equal(searchResult.price, expected.price);
    assert.equal(searchResult.spiceLevel, expected.spiceLevel);
    assert.equal(searchResult.vegType, expected.vegType);
    assert.deepEqual(searchResult.allergens, expected.allergens);
    assert.equal(located.restaurant.id, expected.restaurantId);
    assert.equal(located.restaurant.name, expected.restaurantName);
    assert.equal(located.restaurant.city, expected.city);

    const menu = browseMenu({ restaurantId: expected.restaurantId });
    assert.ok(menu);
    assert.equal(menu.items.length, 25);
    assert.ok(menu.items.some((dish) => dish.id === expected.dishId));
  }

  const knownHyderabadDish = getMenuItemById('D0226');
  assert.ok(knownHyderabadDish);
  assert.equal(knownHyderabadDish.item.name, 'Medu Vada');
  assert.equal(knownHyderabadDish.item.price, 272);
  assert.equal(knownHyderabadDish.item.spiceLevel, 2);
  assert.equal(knownHyderabadDish.restaurant.id, 'R010');
  assert.equal(knownHyderabadDish.restaurant.name, 'Tiffin Hub 10');
  assert.equal(knownHyderabadDish.restaurant.city, 'Hyderabad');

  const zeroSpiceDish = getMenuItemById('D0013');
  assert.ok(zeroSpiceDish);
  assert.equal(zeroSpiceDish.item.spiceLevel, 0);
});

test('Global menu filtering regression: getFilteredMenuForUser never returns unfiltered 25 dishes when restrictions apply across all open restaurants', () => {
  const openRestaurants = RESTAURANTS.filter((r) => r.isOpen);
  assert.ok(openRestaurants.length > 50);

  let testedRestaurants = 0;
  for (const r of openRestaurants) {
    const rawDishes = MENU_ITEMS.filter((d) => d.restaurantId === r.id);
    assert.equal(rawDishes.length, 25);

    // Dynamically create a strict Jain + peanut-free + budget-capped user in that restaurant's city
    const { user } = createEvalUser({
      diet: 'jain',
      allergens: ['peanut', 'tree_nut'],
      city: r.city,
      budget: 260,
    });

    const filtered = getFilteredMenuForUser({ restaurantId: r.id, user });
    assert.ok(filtered);
    assert.equal(filtered.totalDishes, 25);
    assert.equal(
      filtered.eligible.length + filtered.blocked.length,
      filtered.totalDishes
    );

    // Verify EVERY eligible dish satisfies ALL restrictions
    for (const entry of filtered.eligible) {
      assert.equal(entry.dish.vegType, 'veg');
      assert.equal(entry.dish.jainFriendly, true);
      assert.ok(entry.dish.price <= 260);
      assert.ok(entry.dish.allergens !== null);
      const normSet = new Set(entry.dish.allergens.map(normalizeAllergen));
      assert.equal(normSet.has('peanut'), false);
      assert.equal(normSet.has('tree nut'), false);
    }

    // Verify at least some dishes were filtered out (proving get_menu doesn't blindly return all 25)
    assert.ok(filtered.blocked.length > 0, `Expected some dishes filtered out at ${r.id}`);
    testedRestaurants++;
  }

  assert.equal(testedRestaurants, openRestaurants.length);
});

test('Every supported diet (veg, jain, eggetarian, nonveg) is enforced globally across all 6 cities', () => {
  const cities = Array.from(new Set(RESTAURANTS.map((r) => r.city)));
  assert.equal(cities.length, 6);

  const diets: DietProfile[] = ['veg', 'jain', 'eggetarian', 'nonveg'];

  for (const city of cities) {
    for (const diet of diets) {
      const { user } = createEvalUser({
        diet,
        allergens: [],
        city,
        budget: 5000,
      });

      const restaurants = searchEligibleRestaurantsForUser({ user });
      assert.ok(restaurants.length > 0, `Expected eligible restaurants in ${city} for ${diet}`);

      for (const r of restaurants.slice(0, 5)) {
        const menu = getFilteredMenuForUser({ restaurantId: r.restaurant_id, user });
        assert.ok(menu);
        for (const { dish } of menu.eligible) {
          assert.equal(
            isDietCompatible(diet, dish),
            true,
            `Dish ${dish.id} (${dish.vegType}, jain=${dish.jainFriendly}) leaked into ${diet} menu`
          );
        }
      }
    }
  }
});

test('Every dataset allergen and alias is blocked globally', () => {
  const allAllergens = Array.from(
    new Set(MENU_ITEMS.flatMap((d) => d.allergens || []))
  );
  assert.ok(allAllergens.length >= 7);

  const aliasMap: Record<string, string> = {
    peanut: 'peanuts',
    dairy: 'milk',
    tree_nut: 'cashews',
    egg: 'eggs',
    gluten: 'wheat',
    soy: 'soya',
    shellfish: 'prawns',
  };

  for (const allergen of allAllergens) {
    const alias = aliasMap[allergen] || allergen;
    const { user } = createEvalUser({
      diet: 'nonveg',
      allergens: [alias],
      city: 'Bengaluru',
      budget: 5000,
    });

    const { eligible } = filterDishesUniversally({
      dishes: MENU_ITEMS,
      restaurantMap: RESTAURANT_MAP,
      user,
    });

    for (const { dish } of eligible) {
      assert.ok(dish.allergens !== null);
      const normSet = new Set(dish.allergens.map(normalizeAllergen));
      assert.equal(
        normSet.has(normalizeAllergen(allergen)),
        false,
        `Dish ${dish.id} with ${allergen} leaked for user allergic to ${alias}`
      );
    }

    // Also pick a real dish containing this allergen in Bengaluru and verify add_to_cart rejects it
    const unsafeDish = MENU_ITEMS.find((d) => {
      const r = RESTAURANT_MAP.get(d.restaurantId);
      return (
        r?.isOpen &&
        r.city === 'Bengaluru' &&
        d.allergens?.includes(allergen)
      );
    });
    if (unsafeDish) {
      assert.throws(
        () => setDishQuantity(unsafeDish.id, 1, user.id),
        /contains your allergen/i
      );
    }
  }
});

test('Unknown/null allergen information is blocked when user has any allergy', () => {
  const sampleDish = { ...MENU_ITEMS[0], id: 'SYNTH_NULL_ALLERGEN', allergens: null };
  const sampleRest = RESTAURANT_MAP.get(sampleDish.restaurantId)!;
  const openRest = { ...sampleRest, isOpen: true };
  const mapWithOpen = new Map(RESTAURANT_MAP);
  mapWithOpen.set(openRest.id, openRest);

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: ['peanut'],
    city: openRest.city,
    budget: 5000,
  });

  const { eligible, blocked } = filterDishesUniversally({
    dishes: [sampleDish],
    restaurantMap: mapWithOpen,
    user,
  });

  assert.equal(eligible.length, 0);
  assert.equal(blocked.length, 1);
  assert.match(blocked[0].reason, /unknown/i);
});

test('Combined filters & empty results: maxPrice + maxSpice + minRating + maxEtaMin + jainOnly', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Mumbai',
    budget: 500,
  });

  const { eligible } = filterDishesUniversally({
    dishes: MENU_ITEMS,
    restaurantMap: RESTAURANT_MAP,
    user,
    criteria: {
      maxPrice: 350,
      maxSpice: 2,
      minRating: 3.5,
      maxEtaMin: 45,
      jainOnly: true,
    },
  });

  for (const { dish, restaurant, etaMin } of eligible) {
    assert.equal(restaurant.city, 'Mumbai');
    assert.equal(restaurant.isOpen, true);
    assert.equal(dish.jainFriendly, true);
    assert.ok(dish.price <= 350);
    assert.ok(dish.spiceLevel <= 2);
    assert.ok(dish.rating >= 3.5);
    assert.ok(etaMin <= 45);
    assert.equal(etaMin, computeEtaMinutes(restaurant, dish.prepTimeMinutes));
  }

  // Impossible budget returns empty results cleanly
  const impossible = filterDishesUniversally({
    dishes: MENU_ITEMS,
    restaurantMap: RESTAURANT_MAP,
    user,
    criteria: { maxPrice: 1 },
  });
  assert.equal(impossible.eligible.length, 0);
});

test('REST browseMenu(safeOnly=true) and MCP getFilteredMenuForUser return identical eligible dishes', () => {
  const targetRest = RESTAURANTS.find((r) => r.isOpen && r.city === 'Hyderabad')!;
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: ['dairy'],
    city: 'Hyderabad',
    budget: 350,
  });

  const mcpMenu = getFilteredMenuForUser({
    restaurantId: targetRest.id,
    user,
    criteria: { minSpice: 2 },
  });
  const restMenu = browseMenu({
    restaurantId: targetRest.id,
    user,
    safeOnly: true,
    minSpice: 2,
  });

  assert.ok(mcpMenu && restMenu);
  const mcpIds = mcpMenu.eligible.map((e) => e.dish.id);
  const restIds = restMenu.items.map((i) => i.id);
  assert.deepEqual(restIds, mcpIds);
});

test('Performance: universal filtering across all 3,000 dishes completes in under 500ms', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Delhi',
    budget: 400,
  });

  const t0 = performance.now();
  const res = filterDishesUniversally({
    dishes: MENU_ITEMS,
    restaurantMap: RESTAURANT_MAP,
    user,
    criteria: { minSpice: 2, maxEtaMin: 40 },
  });
  const elapsedMs = performance.now() - t0;

  assert.ok(res.eligible.length > 0);
  assert.ok(elapsedMs < 500, `Expected < 500ms, took ${elapsedMs.toFixed(2)}ms`);
});
