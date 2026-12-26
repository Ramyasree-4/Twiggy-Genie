import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { getOrders } from '../services/orderService.js';

function createCartUser() {
  return createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 }).user;
}

for (const quantity of [1, 3]) {
  test(`adding ${quantity} item(s) without preview never enters checkout`, async () => {
    const user = createCartUser();
    const result = await executeNaturalLanguageCommand(
      `Add ${quantity} D0001 from R001 to my cart. Do not preview or place an order.`,
      'openai', user.id, `add-only-${user.id}`
    );
    assert.deepEqual(result.toolTraces.map((trace) => trace.tool), ['add_to_cart']);
    assert.deepEqual(result.toolTraces[0].arguments, {
      dish_id: 'D0001', quantity, replace_cart: false, restaurant_id: 'R001',
    });
    assert.equal(getCartSummary(user.id).items[0]?.quantity, quantity);
    assert.equal(result.requiresOrderConfirmation, undefined);
    assert.equal(result.confirmationId, undefined);
    assert.doesNotMatch(result.reply, /confirm.*(?:place|order)|cannot place order/i);
    assert.equal(getOrders(user.id).length, 0);
  });
}

test('explicit replacement changes the cart without entering checkout', async () => {
  const user = createCartUser();
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  const result = await executeNaturalLanguageCommand(
    'Replace my cart with 2 D0226 from R010 in Hyderabad. Do not preview or place an order.',
    'demo', user.id, `replace-${user.id}`
  );
  assert.deepEqual(result.toolTraces.map((trace) => trace.tool), ['add_to_cart']);
  assert.deepEqual(result.toolTraces[0].arguments, {
    dish_id: 'D0226', quantity: 2, replace_cart: true, restaurant_id: 'R010',
  });
  assert.deepEqual(getCartSummary(user.id).items.map((item) => [item.itemId, item.quantity]), [['D0226', 2]]);
  assert.equal(getOrders(user.id).length, 0);
});

test('add and show reads the updated cart without previewing', async () => {
  const user = createCartUser();
  const result = await executeNaturalLanguageCommand(
    'Add 2 D0001 from R001 to my cart and show my updated cart. Do not preview or place an order.',
    'demo', user.id, `add-show-${user.id}`
  );
  assert.deepEqual(result.toolTraces.map((trace) => trace.tool), ['add_to_cart', 'view_cart']);
  assert.equal(result.cart.items[0]?.quantity, 2);
  assert.match(result.reply, /Current Cart/);
  assert.equal(result.requiresOrderConfirmation, undefined);
  assert.equal(getOrders(user.id).length, 0);
});

test('checkout requires a separate preview and explicit confirmation', async () => {
  const user = createCartUser();
  const session = `checkout-${user.id}`;
  const added = await executeNaturalLanguageCommand('Add 1 D0001 from R001 to cart', 'demo', user.id, session);
  assert.deepEqual(added.toolTraces.map((trace) => trace.tool), ['add_to_cart']);
  assert.equal(getOrders(user.id).length, 0);
  const preview = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, session);
  assert.deepEqual(preview.toolTraces.map((trace) => trace.tool), ['preview_order']);
  assert.ok(preview.confirmationId);
  assert.equal(getOrders(user.id).length, 0);
  const confirmed = await executeNaturalLanguageCommand('Yes, confirm', 'demo', user.id, session);
  assert.deepEqual(confirmed.toolTraces.map((trace) => trace.tool), ['place_order']);
  assert.equal(confirmed.toolTraces[0].arguments.confirmation_id, preview.confirmationId);
  assert.equal(getOrders(user.id).length, 1);
});
