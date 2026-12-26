import assert from 'node:assert/strict';
import test from 'node:test';
import { createEvalUser } from '../services/authService.js';
import {
  addToCart,
  getCartSummary,
  setDishQuantity,
  updateCartItemQuantity,
} from '../services/cartService.js';
import {
  placeOrderWithConfirmation,
  previewOrder,
} from '../services/orderService.js';
import { store } from '../store/state.js';
import { MENU_ITEMS } from '../data/dataset.js';

// Dataset reference records from data/twiggy_genie_v1/dishes.json (R001 in Bengaluru):
// D0001: Mysore Masala Dosa | veg | jain_friendly: false | allergens: [] | price: 343
// D0002: Chettinad Chicken  | nonveg | jain_friendly: false | allergens: [] | price: 286
// D0003: Rava Upma          | veg | jain_friendly: true  | allergens: ["gluten", "tree_nut"] | price: 343
// D0005: Idli Sambar        | veg | jain_friendly: true  | allergens: [] | price: 286

test('Budget guardrail: blocks adding dish exceeding budget and never mutates cart', () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 300,
  });

  // D0001 costs ₹343 > ₹300 budget -> must reject before entering cart
  assert.throws(
    () => addToCart({ itemId: 'D0001', quantity: 1 }, user.id),
    /exceeds your food budget/i
  );
  assert.equal(getCartSummary(user.id).items.length, 0);

  // D0005 costs ₹286 <= ₹300 -> succeeds
  const cart1 = addToCart({ itemId: 'D0005', quantity: 1 }, user.id);
  assert.equal(cart1.total, 286);

  // Increasing quantity to 2 (₹572 > ₹300) -> must reject and keep quantity at 1
  const ciId = cart1.items[0].cartItemId;
  assert.throws(
    () => updateCartItemQuantity(ciId, 2, user.id),
    /exceeds your food budget/i
  );
  assert.equal(getCartSummary(user.id).items[0].quantity, 1);
  assert.equal(getCartSummary(user.id).total, 286);
});

test('Dietary restrictions: enforces veg, jain, and nonveg in backend code', () => {
  const vegUser = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  }).user;

  // Non-veg D0002 blocked for veg user
  assert.throws(
    () => setDishQuantity('D0002', 1, vegUser.id),
    /violates your 'veg' dietary preference/i
  );
  assert.equal(getCartSummary(vegUser.id).items.length, 0);

  const jainUser = createEvalUser({
    diet: 'jain',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  }).user;

  // Veg but non-Jain D0001 blocked for jain user
  assert.throws(
    () => setDishQuantity('D0001', 1, jainUser.id),
    /violates your 'jain' dietary preference/i
  );
  assert.equal(getCartSummary(jainUser.id).items.length, 0);

  // Jain-friendly D0005 allowed for jain user
  const jainCart = setDishQuantity('D0005', 1, jainUser.id);
  assert.equal(jainCart.items.length, 1);
  assert.equal(jainCart.items[0].itemId, 'D0005');
});

test('Allergen guardrail: blocks dishes with matching allergen (including aliases)', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: ['cashews'], // alias for 'tree nut'
    city: 'Bengaluru',
    budget: 1000,
  });

  // D0003 has ["gluten", "tree_nut"] -> blocked as contains_allergen
  assert.throws(
    () => addToCart({ itemId: 'D0003', quantity: 1 }, user.id),
    /contains your allergen/i
  );
  assert.equal(getCartSummary(user.id).items.length, 0);

  // D0005 has [] allergens without cross-contamination verification -> blocked as unknown
  assert.throws(
    () => addToCart({ itemId: 'D0005', quantity: 1 }, user.id),
    /cannot verify safe|cross-contamination/i
  );
  assert.equal(getCartSummary(user.id).items.length, 0);
});

test('Cart isolation & confirmation validation: preview_order and place_order re-validate restrictions', () => {
  const userA = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  }).user;

  const userB = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  }).user;

  addToCart({ itemId: 'D0005', quantity: 1 }, userA.id);
  addToCart({ itemId: 'D0002', quantity: 1 }, userB.id);

  // Carts are strictly isolated per user
  assert.equal(getCartSummary(userA.id).items[0].itemId, 'D0005');
  assert.equal(getCartSummary(userB.id).items[0].itemId, 'D0002');

  // Preview issues confirmation_id
  const previewA = previewOrder(userA.id);
  assert.ok(previewA.confirmation_id);

  // User B cannot place order using User A's confirmation_id
  assert.throws(
    () =>
      placeOrderWithConfirmation({
        userId: userB.id,
        confirmationId: previewA.confirmation_id,
      }),
    /Invalid, expired, used, or outdated confirmation_id/i
  );

  // If userA's budget is lowered below cart total before place_order, place_order rejects
  store.users.get(userA.id)!.budget = 100;
  assert.throws(
    () =>
      placeOrderWithConfirmation({
        userId: userA.id,
        confirmationId: previewA.confirmation_id,
      }),
    /exceeds your food budget/i
  );

  // Restore budget and place order with valid confirmation_id
  store.users.get(userA.id)!.budget = 1000;
  const order = placeOrderWithConfirmation({
    userId: userA.id,
    confirmationId: previewA.confirmation_id,
  });
  assert.equal(order.status, 'PLACED');
  assert.equal(getCartSummary(userA.id).items.length, 0);

  // Reusing the same confirmation_id fails
  assert.throws(
    () =>
      placeOrderWithConfirmation({
        userId: userA.id,
        confirmationId: previewA.confirmation_id,
      }),
    /Cart is empty|Invalid/i
  );
});

test('Price changes after preview invalidate checkout confirmation', () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  addToCart({ itemId: 'D0001', quantity: 1 }, user.id);
  const preview = previewOrder(user.id);
  const dish = MENU_ITEMS.find((item) => item.id === 'D0001');
  assert.ok(dish);
  const originalPrice = dish.price;

  try {
    dish.price = originalPrice + 1;
    assert.throws(
      () =>
        placeOrderWithConfirmation({
          userId: user.id,
          confirmationId: preview.confirmation_id,
        }),
      /price.*changed.*refresh the cart/i
    );
  } finally {
    dish.price = originalPrice;
  }
});
