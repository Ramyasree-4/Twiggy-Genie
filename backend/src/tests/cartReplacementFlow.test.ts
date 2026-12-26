import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assistant from '../routes/assistant.js';
import cart from '../routes/cart.js';
import mcp from '../routes/mcp.js';
import orders from '../routes/orders.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { addToCart, getCartSummary, setDishQuantity } from '../services/cartService.js';
import { store } from '../store/state.js';

test('named replacement uses the exact dish without a menu or checkout call', async () => {
  const { user } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  const old = setDishQuantity('D0076', 1, user.id, false, false, 2000, 'Hyderabad');
  assert.equal(old.restaurantId, 'R004');
  const result = await executeNaturalLanguageCommand(
    'Replace my existing cart with 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34.',
    'demo', user.id, 'replace-example'
  );
  assert.deepEqual(result.toolTraces.map(t => t.tool), ['add_to_cart']);
  assert.deepEqual(result.toolTraces[0].arguments, {
    dish_id: 'D0827', quantity: 1, restaurant_id: 'R034', replace_cart: true,
  });
  assert.deepEqual(getCartSummary(user.id).items.map(i => [i.itemId, i.quantity]), [['D0827', 1]]);
});

test('cross-restaurant offer requires consent and rejects a changed cart', async () => {
  const { user } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  setDishQuantity('D0076', 1, user.id);
  const command = (text: string) => executeNaturalLanguageCommand(text, 'demo', user.id, 'offer');
  const offer = await command('Add 1 D0827 from R034 to my cart');
  assert.match(offer.reply, /replace/i);
  assert.equal(getCartSummary(user.id).items[0].itemId, 'D0076');
  setDishQuantity('D0076', 2, user.id);
  const stale = await command('Yes');
  assert.deepEqual(stale.toolTraces, []);
  assert.equal(getCartSummary(user.id).items[0].quantity, 2);
  await command('Add 1 D0827 from R034 to my cart');
  const accepted = await command('Yes, replace it');
  assert.deepEqual(accepted.toolTraces.map(t => t.tool), ['add_to_cart']);
  assert.equal(accepted.toolTraces[0].arguments.replace_cart, true);
  assert.equal(getCartSummary(user.id).items[0].itemId, 'D0827');
});

test('explicit REST replacement clears even items from the same restaurant', () => {
  const { user } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  addToCart({ itemId: 'D0076' }, user.id);
  addToCart({ itemId: 'D0079' }, user.id);
  const replaced = addToCart({ itemId: 'D0076', quantity: 2, replaceCart: true }, user.id);
  assert.deepEqual(replaced.items.map(i => [i.itemId, i.quantity]), [['D0076', 2]]);
});

test('authenticated multi-turn confirmation replaces Sweet House with the exact Chaat Darbar dish', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/cart', cart);
  app.use('/api/assistant', assistant);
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
  const command = async (command: string) => {
    const response = await request('/assistant/command', 'POST', { command, provider: 'demo', sessionId: 'replacement' });
    assert.equal(response.status, 200);
    return await response.json() as { reply: string; toolTraces: Array<{ tool: string; arguments: Record<string, unknown> }> };
  };
  try {
    assert.equal((await request('/cart/items', 'POST', { itemId: 'D0126', quantity: 1, activeCity: 'Chennai' })).status, 201);
    const offer = await command('Add 1 D0827 from Chaat Darbar 34 to my cart');
    assert.deepEqual(offer.toolTraces.map(t => t.tool), ['add_to_cart']);
    assert.match(offer.reply, /Sweet House 6.*replace/i);
    const readCart = async () => await (await request('/cart')).json() as {
      restaurantId: string; items: Array<{ itemId: string; quantity: number }>;
    };
    assert.equal((await readCart()).restaurantId, 'R006');
    const confirmed = await command('Yes, replace my existing cart from Sweet House 6 with exactly 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34. Do not place the order.');
    assert.deepEqual(confirmed.toolTraces.map(t => t.tool), ['add_to_cart']);
    assert.deepEqual(confirmed.toolTraces[0].arguments, {
      dish_id: 'D0827', restaurant_id: 'R034', quantity: 1, replace_cart: true,
    });
    const updated = await readCart();
    assert.equal(updated.restaurantId, 'R034');
    assert.deepEqual(updated.items.map(i => [i.itemId, i.quantity]), [['D0827', 1]]);
    assert.equal((await (await request('/orders')).json() as { orders: unknown[] }).orders.length, 0);
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});

test('detailed replacement confirmation cannot change the offered target or quantity', async () => {
  const { user } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  setDishQuantity('D0126', 1, user.id, false, false, 2000, 'Chennai');
  const command = (text: string) => executeNaturalLanguageCommand(text, 'demo', user.id, 'mismatch');
  for (const confirmation of [
    'Yes, replace my cart with 2 D0827 from Chaat Darbar 34',
    'Yes, replace my cart with 1 D0827 from Sweet House 6',
    'Yes, replace my cart with 1 D0827 from R999',
    'Yes, replace my cart with 1 D0076 from Royal Corner 4',
  ]) {
    await command('Add 1 D0827 from Chaat Darbar 34 to my cart');
    const blocked = await command(confirmation);
    assert.deepEqual(blocked.toolTraces, []);
    assert.match(blocked.reply, /differ/i);
    assert.equal(getCartSummary(user.id).restaurantId, 'R006');
  }
});

test('live HTTP and Streamable MCP cover shared replacement and checkout', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/cart', cart);
  app.use('/api/assistant', assistant);
  app.use('/api/orders', orders);
  app.use('/mcp', mcp);
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
    res.status(401).json({ error: err.message }));
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const owner = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  const other = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 });
  const request = (path: string, method = 'GET', body?: unknown, token = owner.token) => fetch(base + '/api' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const command = async (text: string) => {
    const response = await request('/assistant/command', 'POST', { command: text, provider: 'demo', sessionId: 'flow' });
    assert.equal(response.status, 200);
    return await response.json() as { toolTraces: Array<{ tool: string; arguments: Record<string, unknown> }>; confirmationId?: string; latestOrderId?: string };
  };
  const client = new Client({ name: 'replacement-flow', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
      requestInit: { headers: { Authorization: 'Bearer ' + owner.token } },
    }));
    const add = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0076', quantity: 1 } });
    assert.ok(!add.isError);
    const conflict = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0827', quantity: 1 } });
    assert.ok(conflict.isError);
    const replaced = await command('Replace my existing cart with 1 Mysore Masala Dosa (D0827) from Chaat Darbar 34.');
    assert.deepEqual(replaced.toolTraces.map(t => t.tool), ['add_to_cart']);
    const read = async (token = owner.token) => await (await request('/cart', 'GET', undefined, token)).json() as {
      items: Array<{ cartItemId: string; itemId: string; quantity: number }>; itemCount: number;
    };
    let current = await read();
    assert.deepEqual(current.items.map(i => [i.itemId, i.quantity]), [['D0827', 1]]);
    assert.equal((await read(other.token)).itemCount, 0);
    assert.equal((await request('/cart/items/' + current.items[0].cartItemId, 'PATCH', { quantity: 2 })).status, 200);
    const viewed = await command('Show my cart');
    assert.deepEqual(viewed.toolTraces.map(t => t.tool), ['view_cart']);
    current = await read();
    assert.equal(current.items[0].quantity, 2);
    const preview = await client.callTool({ name: 'preview_order', arguments: {} });
    const id = (preview.structuredContent as { confirmation_id: string }).confirmation_id;
    assert.ok(id);
    const noConsent = await request('/orders', 'POST', { confirmationId: id, confirmed: false });
    assert.equal(noConsent.status, 400);
    await request('/cart/items/' + current.items[0].cartItemId, 'PATCH', { quantity: 1 });
    assert.ok((await client.callTool({ name: 'place_order', arguments: { confirmation_id: id, confirmed: true } })).isError);
    const next = await command('Preview my order');
    assert.ok(next.confirmationId);
    store.confirmations.get(next.confirmationId)!.expiresAtMs = Date.now() - 1;
    const expired = await client.callTool({ name: 'place_order', arguments: { confirmation_id: next.confirmationId, confirmed: true } });
    assert.ok(expired.isError);
    assert.equal((await read()).itemCount, 1);
    const fresh = await command('Preview my order');
    assert.ok(fresh.confirmationId);
    const placed = await command('Yes, I confirm');
    assert.deepEqual(placed.toolTraces.map(t => t.tool), ['place_order']);
    assert.equal(placed.toolTraces[0].arguments.confirmation_id, fresh.confirmationId);
    assert.ok(placed.latestOrderId);
    assert.ok((await client.callTool({ name: 'place_order', arguments: { confirmation_id: fresh.confirmationId, confirmed: true } })).isError);
    assert.equal((await read()).itemCount, 0);
    assert.equal((await request('/cart/items', 'POST', { itemId: 'D0827' })).status, 201);
    current = await read();
    assert.equal((await request('/cart/items/' + current.items[0].cartItemId, 'DELETE')).status, 200);
    assert.equal((await request('/cart', 'DELETE')).status, 200);
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
