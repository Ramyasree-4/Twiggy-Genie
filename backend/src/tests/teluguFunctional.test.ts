import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeNaturalLanguageInput } from '../services/intentRouter.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { RESTAURANTS } from '../data/dataset.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { advanceOrderStatus, cancelOrder, getOrderById, placeOrderWithConfirmation, previewOrder } from '../services/orderService.js';
import { MENU_ITEMS } from '../data/dataset.js';
import { computeEtaMinutes } from '../services/guardrailService.js';

test('Telugu and mixed requests use existing food and cart workflows', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const ask = (text: string) => executeNaturalLanguageCommand(text, 'demo', user.id, 'telugu');
  const restaurants = await ask('నాకు బెంగళూరులో వెజిటేరియన్ రెస్టారెంట్లు చూపించు.');
  assert.equal(restaurants.toolTraces[0]?.tool, 'search_restaurants');
  assert.equal(restaurants.toolTraces[0]?.arguments.city, 'Bengaluru');
  assert.equal(restaurants.toolTraces[0]?.arguments.diet, 'veg');
  const dish = await ask('నాకు మసాలా దోసె కావాలి.');
  assert.equal(dish.toolTraces[0]?.tool, 'search_dishes');
  assert.equal(dish.cart.itemCount, 0);
  const budget = await ask('నా బడ్జెట్ 500 రూపాయలు.');
  assert.match(budget.reply, /500/); assert.equal(budget.toolTraces.length, 0);
  assert.equal((await ask('నా కార్ట్ చూపించు.')).toolTraces[0]?.tool, 'view_cart');
  const no = await ask('ఆర్డర్‌ను ఇంకా కన్ఫర్మ్ చేయలేదు.');
  assert.ok(no.toolTraces.every(t => t.tool !== 'place_order'));
  const tracking = await ask('నా ఆర్డర్ స్టేటస్ చెప్పు.');
  assert.equal(tracking.toolTraces[0]?.tool, 'track_order');
  assert.ok(tracking.toolTraces.every(t => t.tool !== 'place_order'));
  assert.match(normalizeNaturalLanguageInput('D0827 2 ₹184 మసాలా దోసె'), /D0827 2 ₹184/);
  const mixed = await ask('Hyderabad లో vegetarian restaurants చూపించు');
  assert.equal(mixed.toolTraces[0]?.arguments.city, 'Hyderabad');
});

test('Operating status answers use dataset flags without restaurant search', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const closed = RESTAURANTS.find(r => r.city === user.city && !r.isOpen);
  const list = await executeNaturalLanguageCommand('Which restaurants are closed?', 'demo', user.id);
  assert.deepEqual(list.toolTraces, []);
  if (closed) {
    assert.ok(list.reply.includes(closed.id));
    const named = await executeNaturalLanguageCommand(`Is ${closed.id} open?`, 'demo', user.id);
    assert.match(named.reply, /closed/); assert.deepEqual(named.toolTraces, []);
  }
  assert.ok(!list.reply.includes('is open'));
});

test('Closed restaurants and projected ₹2,058 subtotal are rejected without changing the cart', () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const closed = RESTAURANTS.find(r => r.city === user.city && !r.isOpen);
  assert.ok(closed);
  const dish = MENU_ITEMS.find(d => d.restaurantId === closed.id)!;
  assert.throws(() => setDishQuantity(dish.id, 1, user.id), /closed/i);
  setDishQuantity('D0001', 5, user.id);
  assert.throws(() => setDishQuantity('D0001', 6, user.id), /2058|2,058/);
  assert.equal(getCartSummary(user.id).total, 1715);
  const preview = previewOrder(user.id);
  const restaurant = RESTAURANTS.find(r => r.id === 'R001')!;
  const wasOpen = restaurant.isOpen;
  try {
    restaurant.isOpen = false;
    assert.throws(() => placeOrderWithConfirmation({ userId: user.id, confirmationId: preview.confirmation_id }), /closed/i);
    assert.equal(getCartSummary(user.id).total, 1715);
    restaurant.isOpen = true;
    const reopened = setDishQuantity('D0001', 1, user.id);
    assert.equal(reopened.items.length, 1, 'Reopened restaurants accept new cart items');
  } finally { restaurant.isOpen = wasOpen; }
});

test('Delivery ETA uses dish preparation minutes plus restaurant distance travel time', () => {
  const restaurant = RESTAURANTS.find(r => r.id === 'R001')!;
  const near = { ...restaurant, lat: 12.9716, lng: 77.5946 };
  const far = { ...restaurant, lat: 13.06, lng: 77.68 };
  assert.equal(computeEtaMinutes(near, 10), 12, 'Minimum modeled distance adds 2 minutes to prep');
  assert.equal(computeEtaMinutes(near, 20), 22, 'Changing preparation time changes ETA');
  assert.ok(computeEtaMinutes(far, 10) > computeEtaMinutes(near, 10), 'Greater distance increases ETA');
  assert.equal(computeEtaMinutes(far, 20) - computeEtaMinutes(far, 10), 10);
});

test('Placed order ETA uses the longest preparation time among the actual cart dishes', () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const restaurant = RESTAURANTS.find(r => r.id === 'R001')!;
  const first = MENU_ITEMS.find(d => d.restaurantId === restaurant.id && d.available)!;
  setDishQuantity(first.id, 1, user.id);
  const cart = getCartSummary(user.id);
  const preview = previewOrder(user.id);
  const order = placeOrderWithConfirmation({ userId: user.id, confirmationId: preview.confirmation_id });
  const longestPrep = Math.max(first.prepTimeMinutes, ...cart.items.map(i =>
    MENU_ITEMS.find(d => d.id === i.itemId)!.prepTimeMinutes));
  assert.equal(order.estimatedDelivery, `${computeEtaMinutes(restaurant, longestPrep)} min`);
});

test('Simulated lifecycle and cancellation follow the allowed transitions', () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  setDishQuantity('D0001', 1, user.id);
  const preview = previewOrder(user.id);
  const order = placeOrderWithConfirmation({ userId: user.id, confirmationId: preview.confirmation_id });
  assert.equal(getOrderById(order.orderId, user.id)?.status, 'PLACED');
  assert.equal(advanceOrderStatus(order.orderId, user.id).status, 'ACCEPTED');
  assert.equal(advanceOrderStatus(order.orderId, user.id).status, 'PREPARING');
  assert.throws(() => cancelOrder(order.orderId, user.id), /too late/i);
  assert.equal(advanceOrderStatus(order.orderId, user.id).status, 'OUT_FOR_DELIVERY');
  assert.equal(advanceOrderStatus(order.orderId, user.id).status, 'DELIVERED');
  setDishQuantity('D0001', 1, user.id);
  const second = previewOrder(user.id);
  const cancellable = placeOrderWithConfirmation({ userId: user.id, confirmationId: second.confirmation_id });
  assert.equal(cancelOrder(cancellable.orderId, user.id).status, 'CANCELLED');
});
