import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { validateDeliveryAddressForCity } from '../services/guardrailService.js';
import { getOrders, placeOrderWithConfirmation, previewOrder } from '../services/orderService.js';
import { getCities } from '../services/restaurantService.js';
import { store } from '../store/state.js';

for (const [city, locality] of [
  ['Hyderabad', 'Boduppal'], ['Hyderabad', 'Madhapur'],
  ['Bengaluru', 'Indiranagar'], ['Mumbai', 'Andheri'],
  ['Delhi', 'Saket'], ['Chennai', 'Adyar'], ['Pune', 'Kothrud'],
]) {
  test(`saved ${locality} address resolves to ${city} without a city suffix`, () => {
    assert.doesNotThrow(() => validateDeliveryAddressForCity(locality, city, getCities(), city));
  });
}

test('a city name alone cannot verify an unknown delivery locality', () => {
  for (const address of ['Hyderabad, India', 'Unknown Colony, Hyderabad']) {
    assert.throws(() => validateDeliveryAddressForCity(address, 'Hyderabad', getCities(), 'Hyderabad'),
      /confirm or update.*address/i);
  }
});

test('structured state and PIN must agree with the indexed locality', () => {
  assert.doesNotThrow(() => validateDeliveryAddressForCity('Boduppal, Telangana 500092', 'Hyderabad', getCities(), 'Hyderabad'));
  assert.doesNotThrow(() => validateDeliveryAddressForCity('Indiranagar, Karnataka 560038', 'Bengaluru', getCities(), 'Bengaluru'));
  assert.throws(() => validateDeliveryAddressForCity('Boduppal, Karnataka 500092', 'Hyderabad', getCities()), /Karnataka/);
  assert.throws(() => validateDeliveryAddressForCity('Boduppal, Telangana 560038', 'Hyderabad', getCities()), /PIN/i);
});

test('Boduppal checkout places the ₹184 Chaat Darbar 34 order', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 1000 });
  store.getUser(user.id).defaultAddress = 'Boduppal';
  const session = `boduppal-${user.id}`;
  setDishQuantity('D0827', 1, user.id, false, false, 1000, 'Hyderabad');
  const preview = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, session);
  assert.ok(preview.confirmationId);
  const placed = await executeNaturalLanguageCommand('Yes, I confirm', 'demo', user.id, session);
  assert.deepEqual(placed.toolTraces.map((trace) => trace.tool), ['place_order']);
  assert.equal(placed.toolTraces[0].arguments.confirmation_id, preview.confirmationId);
  const order = getOrders(user.id)[0];
  assert.equal(order.restaurantName, 'Chaat Darbar 34');
  assert.equal(order.deliveryAddress, 'Boduppal');
  assert.equal(order.total, 184);
});

test('unverifiable and out-of-area addresses preserve cart and pending confirmation', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 1000 });
  store.getUser(user.id).defaultAddress = 'Unknown Colony';
  const session = `address-retry-${user.id}`;
  const key = `${user.id}:${session}`;
  setDishQuantity('D0827', 1, user.id, false, false, 1000, 'Hyderabad');
  const preview = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, session);
  assert.ok(preview.confirmationId);
  const failed = await executeNaturalLanguageCommand('Yes, I confirm', 'demo', user.id, session);
  assert.match(failed.reply, /confirm or update.*address/i);
  assert.equal(getCartSummary(user.id).items[0].itemId, 'D0827');
  assert.equal(store.sessionLastConfirmationId.get(key), preview.confirmationId);
  assert.equal(store.confirmations.get(preview.confirmationId)?.used, false);
  assert.equal(getOrders(user.id).length, 0);
  assert.throws(() => placeOrderWithConfirmation({
    userId: user.id, sessionKey: key, confirmationId: preview.confirmationId!,
    deliveryAddress: 'Indiranagar, Hyderabad',
  }), /Delivery address.*Bengaluru/i);
  assert.throws(() => placeOrderWithConfirmation({
    userId: user.id, sessionKey: key, confirmationId: preview.confirmationId!,
    deliveryAddress: 'Warangal, Hyderabad',
  }), /Delivery address.*Warangal/i);
  store.getUser(user.id).defaultAddress = 'Boduppal';
  const retried = await executeNaturalLanguageCommand('Yes, I confirm', 'demo', user.id, session);
  assert.ok(retried.latestOrderId);
  assert.equal(getOrders(user.id).length, 1);
});

test('a stale profile city cannot supply an invented delivery address', () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });
  setDishQuantity('D0827', 1, user.id, false, false, 1000, 'Hyderabad');
  const preview = previewOrder(user.id, 1000, 'Hyderabad');
  assert.throws(() => placeOrderWithConfirmation({
    userId: user.id, confirmationId: preview.confirmation_id, activeCity: 'Hyderabad',
    effectiveBudget: 1000,
  }), /confirm or update.*address/i);
  assert.equal(store.confirmations.get(preview.confirmation_id)?.used, false);
  assert.equal(getCartSummary(user.id).itemCount, 1);
});
