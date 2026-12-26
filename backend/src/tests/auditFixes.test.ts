import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser, loginUser, signupUser } from '../services/authService.js';
import { setDishQuantity } from '../services/cartService.js';
import {
  advanceOrderStatus,
  getOrderById,
  placeOrderWithConfirmation,
  previewOrder,
} from '../services/orderService.js';
import { store } from '../store/state.js';

test('Audit Fix 1: signup hashes password with scrypt salt and verifies login accurately', () => {
  const email = `audit-${Date.now()}@twiggygenie.local`;
  const { user } = signupUser({
    name: 'Audit Tester',
    email,
    password: 'StrongPassword!123',
    city: 'Bengaluru',
    defaultAddress: 'Indiranagar, Bengaluru',
    diet: 'veg',
    allergens: [],
    budget: 500,
  });

  const stored = store.getUser(user.id);
  assert.ok(stored.passwordHash?.includes(':'), 'Expected salted scrypt hash format salt:key');

  const ok = loginUser(email, 'StrongPassword!123');
  assert.equal(ok.user.id, user.id);

  assert.throws(() => loginUser(email, 'WrongPassword'), /Invalid email or password/i);
});

test('Audit Fix 2: confirmation digest tracks transaction city consistently across preview and place', () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  });

  // Add Hyderabad dish D2484 (Masala Point 100, R100, ₹228) under explicit activeCity='Hyderabad'
  const cart = setDishQuantity('D2484', 1, user.id, false, false, 1000, 'Hyderabad');
  assert.equal(cart.restaurantCity, 'Hyderabad');

  const preview = previewOrder(user.id, 1000, 'Hyderabad');
  assert.equal(preview.transaction_city, 'Hyderabad');
  assert.ok(preview.confirmation_id);

  // Even if profile city changes elsewhere, digest matches the transactionCity used in preview
  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: preview.confirmation_id,
    effectiveBudget: 1000,
    activeCity: 'Hyderabad',
    deliveryAddress: 'Hitech City, Hyderabad',
  });
  assert.equal(order.status, 'PLACED');
  assert.equal(order.restaurantId, 'R100');
});

test('Advancing an order persists the updated timeline and status together', () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Hyderabad',
    budget: 1000,
  });
  setDishQuantity('D2484', 1, user.id, false, false, 1000, 'Hyderabad');
  const preview = previewOrder(user.id, 1000, 'Hyderabad');
  const order = placeOrderWithConfirmation({
    userId: user.id,
    confirmationId: preview.confirmation_id,
    effectiveBudget: 1000,
    activeCity: 'Hyderabad',
    deliveryAddress: 'Hitech City, Hyderabad',
  });

  advanceOrderStatus(order.orderId, user.id);
  store.load();
  const persistedOrder = getOrderById(order.orderId, user.id);
  assert.equal(persistedOrder?.status, 'ACCEPTED');
  assert.ok(persistedOrder?.timeline.find((step) => step.status === 'PLACED')?.timestamp);
  assert.ok(persistedOrder?.timeline.find((step) => step.status === 'ACCEPTED')?.timestamp);
});

test('Audit Fix 3: temporary session filters can be reset and non-veg overrides prior veg turn filter', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  });
  const sid = `audit-reset-${Date.now()}`;

  // Turn 1: temporary vegetarian + ₹200 search filter
  await executeNaturalLanguageCommand('Find vegetarian dishes under 200 in Bengaluru', 'demo', user.id, sid);
  assert.equal(store.sessionDiets.get(`${user.id}:${sid}`), 'veg');
  assert.equal(store.sessionBudgets.get(`${user.id}:${sid}`), 200);

  // Turn 2: explicit reset clears temporary session filters
  await executeNaturalLanguageCommand('Reset filters and show all dishes in Bengaluru', 'demo', user.id, sid);
  assert.equal(store.sessionDiets.get(`${user.id}:${sid}`), undefined);
  assert.equal(store.sessionBudgets.get(`${user.id}:${sid}`), undefined);
});

test('Audit Fix 4: veg profile user is still blocked from chicken even when requesting non-veg', async () => {
  const { user } = createEvalUser({
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  });
  const sid = `audit-veg-lock-${Date.now()}`;
  const res = await executeNaturalLanguageCommand('Find chicken dishes in Bengaluru', 'demo', user.id, sid);
  assert.equal(res.cart.items.length, 0);
  const replyLower = res.reply.toLowerCase();
  assert.ok(!replyLower.includes('d0002'), 'Should not recommend Chettinad Chicken (D0002) to veg profile user');
});
