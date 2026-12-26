import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import assistant from '../routes/assistant.js';
import cart from '../routes/cart.js';
import orders from '../routes/orders.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { getOrders, previewOrder, placeOrderWithConfirmation } from '../services/orderService.js';
import { persistState, store } from '../store/state.js';

function createCartSession(label: string) {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sessionId = `checkout-confirm-${label}-${user.id}`;
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  persistState();
  return { user, sessionId, sessionKey: `${user.id}:${sessionId}` };
}

for (const { confirmation, button } of [
  { confirmation: 'Yes, I confirm the checkout preview. Place my order using the latest confirmation ID.', button: false },
  { confirmation: 'Yes', button: false },
  { confirmation: 'Yes, I confirm', button: true },
]) {
  test('authenticated checkout routes confirmation to place_order: ' + (button ? 'button' : confirmation), async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/assistant', assistant);
    app.use('/api/cart', cart);
    app.use('/api/orders', orders);
    const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
      const listener = app.listen(0, () => resolve(listener));
    });
    const { token } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const request = (path: string, method = 'GET', body?: unknown) => fetch(base + '/api' + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const command = async (command: string, confirmationId?: string, sessionId = 'checkout') => {
      const response = await request('/assistant/command', 'POST', { command, provider: 'auto', sessionId, confirmationId });
      assert.equal(response.status, 200);
      return await response.json() as {
        reply: string; confirmationId?: string; latestOrderId?: string;
        toolTraces: Array<{ tool: string; arguments: Record<string, unknown>; result: unknown }>;
      };
    };
    try {
      const added = await command('Add 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34 to my cart');
      assert.deepEqual(added.toolTraces.map(t => t.tool), ['add_to_cart']);
      const firstPreview = await command('Preview my order');
      const preview = await command('Preview my order');
      assert.deepEqual(preview.toolTraces.map(t => t.tool), ['preview_order']);
      assert.ok(preview.confirmationId);
      assert.ok(firstPreview.confirmationId);
      assert.notEqual(firstPreview.confirmationId, preview.confirmationId);
      assert.match(preview.reply, /184/);
      const stale = await command('Yes, I confirm', firstPreview.confirmationId);
      assert.deepEqual(stale.toolTraces, []);
      assert.match(stale.reply, /latest/i);
      const otherSession = await command('Yes', undefined, 'another-session');
      assert.deepEqual(otherSession.toolTraces, []);
      assert.match(otherSession.reply, /no pending checkout/i);
      const before = await (await request('/orders')).json() as { orders: unknown[] };
      assert.equal(before.orders.length, 0);
      const placed = await command(confirmation, button ? preview.confirmationId : undefined);
      assert.deepEqual(placed.toolTraces.map(t => t.tool), ['place_order']);
      assert.equal(placed.toolTraces[0].arguments.confirmation_id, preview.confirmationId);
      const result = placed.toolTraces[0].result as { order_id: string; status: string; initial_status: string };
      assert.ok(placed.latestOrderId);
      assert.equal(result.order_id, placed.latestOrderId);
      assert.equal(result.status, 'PLACED');
      assert.equal(result.initial_status, 'PLACED');
      assert.match(placed.reply, /PLACED/);
      const after = await (await request('/orders')).json() as { orders: unknown[] };
      assert.equal(after.orders.length, 1);
      console.log('AUTH_CHECKOUT_TRACE ' + JSON.stringify({
        mode: button ? 'button' : confirmation,
        calls: [...added.toolTraces, ...firstPreview.toolTraces, ...preview.toolTraces, ...placed.toolTraces]
          .map(({ tool, arguments: args, result: data }) => ({ tool, arguments: args, result: data })),
        staleCalls: stale.toolTraces, otherSessionCalls: otherSession.toolTraces,
      }));
      if (button) {
        await command('Add 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34 to my cart');
        const expiring = await command('Preview my order');
        assert.ok(expiring.confirmationId);
        store.confirmations.get(expiring.confirmationId)!.expiresAtMs = Date.now() - 1;
        const expired = await command('Yes, I confirm', expiring.confirmationId);
        assert.deepEqual(expired.toolTraces, []);
        assert.match(expired.reply, /expired/i);
        assert.equal(expired.latestOrderId, undefined);
        const invalid = await command('Yes, I confirm', 'invalid-confirmation-id');
        assert.deepEqual(invalid.toolTraces, []);
        assert.match(invalid.reply, /latest/i);
        const ordersAfterRejection = await (await request('/orders')).json() as { orders: unknown[] };
        assert.equal(ordersAfterRejection.orders.length, 1);
      }
    } finally {
      const closed = new Promise<void>(resolve => server.close(() => resolve()));
      server.closeAllConnections();
      await closed;
    }
  });
}

test('checkout approval attempts with missing, expired or invalid session state never search or place', async () => {
  const { user, sessionId, sessionKey } = createCartSession('missing-expired-invalid');
  const approval = 'Yes, I confirm the checkout preview. Place my order using the latest confirmation ID.';
  const ask = (text: string) => executeNaturalLanguageCommand(text, 'demo', user.id, sessionId);
  const missing = await ask(approval);
  assert.deepEqual(missing.toolTraces, []);
  assert.match(missing.reply, /preview.*first/i);

  const preview = await ask('Preview my order');
  assert.ok(preview.confirmationId);
  const wrongId = await ask('Place my order with confirmation ID invalid-checkout-id');
  assert.deepEqual(wrongId.toolTraces, []);
  assert.match(wrongId.reply, /invalid/i);
  assert.equal(getOrders(user.id).length, 0);
  const uncertain = await ask('Yes, I confirm the checkout preview?');
  assert.deepEqual(uncertain.toolTraces, []);
  assert.equal(getOrders(user.id).length, 0);
  store.confirmations.get(preview.confirmationId)!.expiresAtMs = Date.now() - 1;
  const expired = await ask(approval);
  assert.deepEqual(expired.toolTraces, []);
  assert.match(expired.reply, /expired/i);

  store.sessionLastConfirmationId.set(sessionKey, 'invalid-session-preview');
  const invalid = await ask(approval);
  assert.deepEqual(invalid.toolTraces, []);
  assert.match(invalid.reply, /invalid/i);
  assert.equal(getOrders(user.id).length, 0);
  assert.equal(getCartSummary(user.id).itemCount, 1);
});

test('checkout confirmation persists the preview ID and calls place_order once with that exact ID', async () => {
  const { user, sessionId, sessionKey } = createCartSession('yes');

  const preview = await executeNaturalLanguageCommand(
    'Preview my order',
    'demo',
    user.id,
    sessionId
  );
  const confirmationId = preview.confirmationId;
  assert.ok(confirmationId);
  assert.deepEqual(preview.toolTraces.map((trace) => trace.tool), ['preview_order']);
  assert.equal(store.sessionLastConfirmationId.get(sessionKey), confirmationId);

  store.load();
  assert.equal(
    store.sessionLastConfirmationId.get(sessionKey),
    confirmationId,
    'The latest confirmation ID must survive a state reload'
  );

  const confirmed = await executeNaturalLanguageCommand(
    'Yes, I confirm',
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(confirmed.toolTraces.map((trace) => trace.tool), ['place_order']);
  assert.equal(confirmed.toolTraces[0]?.arguments.confirmation_id, confirmationId);
  assert.ok(confirmed.latestOrderId);
  assert.equal(store.sessionLastConfirmationId.has(sessionKey), false);
  assert.match(confirmed.reply, /D0001/);
  assert.match(confirmed.reply, /Bengaluru/);

  const result = confirmed.toolTraces[0]?.result as {
    order_id: string;
    restaurant: string;
    items: Array<{ dish_id: string; quantity: number }>;
    total: number;
    status: string;
    initial_status: string;
  };
  assert.equal(result.order_id, confirmed.latestOrderId);
  assert.ok(result.restaurant);
  assert.deepEqual(
    result.items.map(({ dish_id, quantity }) => ({ dish_id, quantity })),
    [{ dish_id: 'D0001', quantity: 1 }]
  );
  assert.ok(result.total > 0);
  assert.equal(result.status, 'PLACED');
  assert.equal(result.initial_status, 'PLACED');
  assert.equal(getOrders(user.id).length, 1);

  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  const reused = await executeNaturalLanguageCommand(
    `Place my order with confirmation_id ${confirmationId}`,
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(reused.toolTraces, []);
  assert.match(reused.reply, /already been used/i);
  assert.equal(getOrders(user.id).length, 1);
});

test('a natural-language checkout confirmation places the latest preview without searching', async () => {
  const { user, sessionId, sessionKey } = createCartSession('latest-natural-language');
  const first = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, sessionId);
  const latest = await executeNaturalLanguageCommand('Preview my order', 'demo', user.id, sessionId);
  assert.ok(first.confirmationId);
  assert.ok(latest.confirmationId);
  assert.notEqual(latest.confirmationId, first.confirmationId);
  assert.equal(store.sessionLastConfirmationId.get(sessionKey), latest.confirmationId);

  const confirmed = await executeNaturalLanguageCommand(
    'Yes, I confirm. Place the order using the confirmation ID from the latest preview',
    'demo', user.id, sessionId
  );
  assert.deepEqual(confirmed.toolTraces.map((trace) => trace.tool), ['place_order']);
  assert.equal(confirmed.toolTraces[0].arguments.confirmation_id, latest.confirmationId);
  assert.ok(confirmed.latestOrderId);
  assert.equal(getOrders(user.id).length, 1);
  assert.equal(store.sessionLastConfirmationId.has(sessionKey), false);
});

test('declining a preview invalidates its ID and makes no order tool call', async () => {
  const { user, sessionId, sessionKey } = createCartSession('no');
  const preview = await executeNaturalLanguageCommand(
    'Preview my order',
    'demo',
    user.id,
    sessionId
  );
  assert.ok(preview.confirmationId);

  const declined = await executeNaturalLanguageCommand('No', 'demo', user.id, sessionId);
  assert.deepEqual(declined.toolTraces, []);
  assert.equal(declined.latestOrderId, undefined);
  assert.equal(declined.cart.itemCount, 1);
  assert.equal(store.sessionLastConfirmationId.has(sessionKey), false);
  assert.equal(store.confirmations.get(preview.confirmationId!)?.used, true);

  const laterConfirmation = await executeNaturalLanguageCommand(
    'Yes',
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(laterConfirmation.toolTraces, []);
  assert.equal(getOrders(user.id).length, 0);
});

test('expired and invalid confirmation IDs are rejected without previewing or placing an order', async () => {
  const { user, sessionId, sessionKey } = createCartSession('expired');
  const preview = await executeNaturalLanguageCommand(
    'Preview my order',
    'demo',
    user.id,
    sessionId
  );
  assert.ok(preview.confirmationId);
  const record = store.confirmations.get(preview.confirmationId!);
  assert.ok(record);
  record.expiresAtMs = Date.now() - 1;
  persistState();

  const expired = await executeNaturalLanguageCommand(
    'I agree',
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(expired.toolTraces, []);
  assert.match(expired.reply, /expired/i);
  assert.equal(store.sessionLastConfirmationId.has(sessionKey), false);
  assert.equal(getOrders(user.id).length, 0);

  const invalid = await executeNaturalLanguageCommand(
    'Place my order with confirmation_id invalid-checkout-id',
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(invalid.toolTraces, []);
  assert.match(invalid.reply, /invalid/i);
  assert.equal(getOrders(user.id).length, 0);
});

test('cart modification after preview invalidates confirmation and prevents placement', async () => {
  const { user, sessionId, sessionKey } = createCartSession('modified');
  const preview = await executeNaturalLanguageCommand(
    'Preview my order',
    'demo',
    user.id,
    sessionId
  );
  assert.ok(preview.confirmationId);

  const changed = await executeNaturalLanguageCommand(
    'Add 1 D0001',
    'demo',
    user.id,
    sessionId
  );
  assert.ok(changed.toolTraces.some((trace) => trace.tool === 'add_to_cart'));
  assert.equal(store.sessionLastConfirmationId.has(sessionKey), false);

  const confirm = await executeNaturalLanguageCommand(
    'Yes, I confirm',
    'demo',
    user.id,
    sessionId
  );
  assert.deepEqual(confirm.toolTraces, []);
  assert.match(confirm.reply, /no pending checkout preview/i);
  assert.equal(getCartSummary(user.id).itemCount, 2);
  assert.equal(getOrders(user.id).length, 0);
});

test('confirmation is bound to its session and remains invalid after cart changes are reversed', () => {
  const { user } = createCartSession('session-binding');
  const preview = previewOrder(user.id, undefined, undefined, 'session-a');
  assert.throws(() => placeOrderWithConfirmation({
    userId: user.id, sessionKey: 'session-b', confirmationId: preview.confirmation_id
  }), /confirmation_id/);
  assert.equal(getOrders(user.id).length, 0);
  setDishQuantity('D0001', 2, user.id, false, false, 2000, 'Bengaluru');
  setDishQuantity('D0001', 1, user.id, false, false, 2000, 'Bengaluru');
  assert.throws(() => placeOrderWithConfirmation({
    userId: user.id, sessionKey: 'session-a', confirmationId: preview.confirmation_id
  }), /confirmation_id/);
  assert.equal(getOrders(user.id).length, 0);
});
