import assert from 'node:assert/strict';
import test from 'node:test';
import { createEvalUser } from '../services/authService.js';
import { addToCart } from '../services/cartService.js';
import {
  browseMenu,
  discoverRestaurants,
  getCities,
  getCuisines,
  getMenuItemById,
} from '../services/restaurantService.js';

test('Workflow 1: R120 (Urban Point 120, Chennai) + D2976 (Chilli Paneer) adds cleanly when activeCity=Chennai despite Bengaluru profile', () => {
  const found = getMenuItemById('D2976');
  assert.ok(found, 'Expected D2976 in dataset');
  assert.equal(found.restaurant.id, 'R120');
  assert.equal(found.restaurant.city, 'Chennai');

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  // Without activeCity, strict city guardrail still rejects mismatch
  assert.throws(
    () => addToCart({ itemId: 'D2976', quantity: 1 }, user.id),
    /outside your city/i
  );

  // With activeCity from the selected restaurant page (Chennai), add succeeds cleanly
  const cart = addToCart({ itemId: 'D2976', quantity: 1, activeCity: found.restaurant.city }, user.id);
  assert.equal(cart.restaurantId, 'R120');
  assert.equal(cart.restaurantCity, 'Chennai');
  assert.equal(cart.items[0].itemId, 'D2976');
  assert.equal(cart.items[0].quantity, 1);
  assert.equal(cart.total, found.item.price);
});

test('Workflow 2: Cross-city cart mixing is rejected without replaceCart and allowed after explicit replaceCart', () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const bengaluruOpen = discoverRestaurants({ city: 'Bengaluru', openOnly: true })[0];
  const chennaiOpen = discoverRestaurants({ city: 'Chennai', openOnly: true })[0];
  const bDish = browseMenu({ restaurantId: bengaluruOpen.id })!.items[0];
  const cDish = browseMenu({ restaurantId: chennaiOpen.id })!.items[0];

  addToCart({ itemId: bDish.id, quantity: 1, activeCity: 'Bengaluru' }, user.id);

  assert.throws(
    () => addToCart({ itemId: cDish.id, quantity: 1, activeCity: 'Chennai', replaceCart: false }, user.id),
    /currently has items from/i
  );

  const replaced = addToCart(
    { itemId: cDish.id, quantity: 2, activeCity: 'Chennai', replaceCart: true },
    user.id
  );
  assert.equal(replaced.restaurantCity, 'Chennai');
  assert.equal(replaced.items[0].itemId, cDish.id);
  assert.equal(replaced.items[0].quantity, 2);
  assert.equal(replaced.total, cDish.price * 2);
});

test('Workflow 3: Dynamic city + cuisine + budget + dietary filtering & add-to-cart works across all 6 cities', () => {
  const cities = getCities();
  const cuisines = getCuisines();
  assert.equal(cities.length, 6);
  assert.ok(cuisines.length >= 8);

  const budgets = [200, 300, 500];
  for (const city of cities) {
    const { user } = createEvalUser({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru', // Intentionally stale default city
      budget: 2000,
    });

    const matches = discoverRestaurants({
      city,
      openOnly: true,
      maxPrice: 500,
      dietary: 'veg',
    });
    assert.ok(matches.length > 0, `Expected open restaurants with veg dishes <= ₹500 in ${city}`);
    for (const r of matches) {
      assert.equal(r.city, city);
      assert.equal(r.isOpen, true);
    }

    // Add a valid dish from the first matching restaurant in this city
    const vegDishes = browseMenu({
      restaurantId: matches[0].id,
      dietary: 'veg',
      maxPrice: 500,
    })!.items;
    assert.ok(vegDishes.length > 0);
    const chosen = vegDishes[0];
    const cart = addToCart({ itemId: chosen.id, quantity: 1, activeCity: city }, user.id);
    assert.equal(cart.restaurantCity, city);
    assert.equal(cart.items[0].itemId, chosen.id);
    assert.equal(cart.total, chosen.price);

    // Check budget filter works across multiple budgets without returning over-budget restaurants
    for (const b of budgets) {
      const bMatches = discoverRestaurants({ city, maxPrice: b });
      for (const r of bMatches) {
        const affordable = browseMenu({ restaurantId: r.id, maxPrice: b })!.items;
        assert.ok(affordable.length > 0, `${r.id} in ${city} must have a dish <= ₹${b}`);
      }
    }
  }
});

test('Workflow 4: Example combinations (Hyderabad/Biryani/₹300, Bengaluru/Chinese/₹500, Chennai/South Indian/₹200)', () => {
  const combos = [
    { city: 'Hyderabad', cuisine: 'Biryani', maxPrice: 300 },
    { city: 'Bengaluru', cuisine: 'Chinese', maxPrice: 500 },
    { city: 'Chennai', cuisine: 'South Indian', maxPrice: 200 },
  ];
  for (const c of combos) {
    const rs = discoverRestaurants({ city: c.city, cuisine: c.cuisine, maxPrice: c.maxPrice, openOnly: true });
    for (const r of rs) {
      assert.equal(r.city, c.city);
      assert.equal(r.cuisine, c.cuisine);
      assert.ok(browseMenu({ restaurantId: r.id, maxPrice: c.maxPrice })!.items.length > 0);
    }
  }
});
