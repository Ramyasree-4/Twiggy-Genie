import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assistant from '../routes/assistant.js';
import cart from '../routes/cart.js';
import dishes from '../routes/dishes.js';
import mcp from '../routes/mcp.js';
import orders from '../routes/orders.js';
import restaurants from '../routes/restaurants.js';
import { createEvalUser } from '../services/authService.js';

test('website, assistant and authenticated MCP share one cart and checkout', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/restaurants', restaurants);
  app.use('/api/dishes', dishes);
  app.use('/api/cart', cart);
  app.use('/api/assistant', assistant);
  app.use('/api/orders', orders);
  app.use('/mcp', mcp);
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(401).json({ error: err.message });
  });
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const owner = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const other = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const request = (path: string, token: string, method = 'GET', body?: unknown) => fetch(base + '/api' + path, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const command = async (text: string) => {
    const response = await request('/assistant/command', owner.token, 'POST', { command: text, provider: 'demo', sessionId: 'unified' });
    assert.equal(response.status, 200);
    return await response.json() as {
      toolTraces: Array<{ tool: string; arguments: Record<string, unknown> }>;
      confirmationId?: string; latestOrderId?: string;
    };
  };
  const client = new Client({ name: 'unified-platform-test', version: '1' });
  try {
    const menu = await request('/restaurants/R001', owner.token);
    assert.equal(menu.status, 200);
    assert.ok((await menu.json() as { items: Array<{ id: string }> }).items.some(i => i.id === 'D0001'));
    assert.equal((await request('/cart/items', owner.token, 'POST', { itemId: 'D0001', quantity: 1 })).status, 201);
    let current = await (await request('/cart', owner.token)).json() as {
      items: Array<{ cartItemId: string; itemId: string; quantity: number; lineTotal: number }>; subtotal: number;
    };
    assert.equal(current.items[0].itemId, 'D0001');
    assert.equal((await (await request('/cart', other.token)).json() as { itemCount: number }).itemCount, 0);
    const search = await request('/dishes?city=Bengaluru&q=upma&diet=veg', owner.token);
    assert.equal(search.status, 200);
    assert.ok((await search.json() as { dishes: Array<{ dish_id: string }> }).dishes.length);
    const added = await command('Add 2 D0003 from R001 to my cart');
    assert.deepEqual(added.toolTraces.map(t => t.tool), ['add_to_cart']);
    current = await (await request('/cart', owner.token)).json() as typeof current;
    assert.equal(current.items.length, 2);
    assert.equal(current.subtotal, 343 + 2 * 343);
    const viewed = await command('Show my cart');
    assert.deepEqual(viewed.toolTraces.map(t => t.tool), ['view_cart']);
    const item = current.items.find(i => i.itemId === 'D0003')!;
    assert.equal((await request('/cart/items/' + item.cartItemId, owner.token, 'PATCH', { quantity: 3 })).status, 200);
    current = await (await request('/cart', owner.token)).json() as typeof current;
    assert.equal(current.subtotal, 343 + 3 * 343);
    assert.equal((await request('/cart/items/' + item.cartItemId, owner.token, 'DELETE')).status, 200);
    assert.equal((await request('/cart', owner.token, 'DELETE')).status, 200);
    assert.equal((await (await request('/cart', owner.token)).json() as { itemCount: number }).itemCount, 0);
    // Add through the website's dish-search result and inspect through Streamable HTTP.
    assert.equal((await request('/cart/items', owner.token, 'POST', { itemId: 'D0001', quantity: 1 })).status, 201);
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
      requestInit: { headers: { Authorization: `Bearer ${owner.token}` } },
    }));
    const mcpCart = await client.callTool({ name: 'view_cart', arguments: {} });
    assert.equal((mcpCart.structuredContent as { itemCount: number }).itemCount, 1);
    const preview = await command('Preview my order');
    assert.deepEqual(preview.toolTraces.map(t => t.tool), ['preview_order']);
    assert.ok(preview.confirmationId);
    const confirmed = await command('Yes, I confirm');
    assert.deepEqual(confirmed.toolTraces.map(t => t.tool), ['place_order']);
    assert.equal(confirmed.toolTraces[0].arguments.confirmation_id, preview.confirmationId);
    assert.ok(confirmed.latestOrderId);
    assert.equal((await (await request('/cart', owner.token)).json() as { itemCount: number }).itemCount, 0);
    assert.equal((await (await request('/orders', owner.token)).json() as { orders: unknown[] }).orders.length, 1);
    assert.equal((await (await request('/orders', other.token)).json() as { orders: unknown[] }).orders.length, 0);
    const restricted = createEvalUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 100 });
    assert.equal((await request('/cart/items', restricted.token, 'POST', { itemId: 'D0002', quantity: 1 })).status, 400);
    assert.equal((await request('/cart/items', restricted.token, 'POST', { itemId: 'D0001', quantity: 1 })).status, 400);
    const restrictedSearch = await (await request('/dishes?city=Bengaluru', restricted.token)).json() as { dishes: unknown[] };
    assert.equal(restrictedSearch.dishes.length, 0);

    assert.equal((await request('/cart/items', owner.token, 'POST', { itemId: 'D0001' })).status, 201);
    const mcpPreview = await client.callTool({ name: 'preview_order', arguments: {} });
    const mcpId = (mcpPreview.structuredContent as { confirmation_id: string }).confirmation_id;
    const webPreview = await (await request('/orders/preview', owner.token, 'POST')).json() as { confirmation_id: string };
    assert.notEqual(webPreview.confirmation_id, mcpId);
    const stale = await client.callTool({ name: 'place_order', arguments: { confirmation_id: mcpId, confirmed: true } });
    assert.ok(stale.isError);
    const failed = await request('/orders', owner.token, 'POST', {
      confirmed: true, confirmationId: webPreview.confirmation_id, deliveryAddress: 'Boduppal, Bengaluru',
    });
    assert.equal(failed.status, 400);
    assert.equal((await (await request('/cart', owner.token)).json() as { itemCount: number }).itemCount, 1);
    const retry = await request('/orders', owner.token, 'POST', {
      confirmed: true, confirmationId: webPreview.confirmation_id, deliveryAddress: 'Indiranagar, Bengaluru',
    });
    assert.equal(retry.status, 201);

    // A preview can move between the website and assistant within the same login.
    assert.equal((await request('/cart/items', owner.token, 'POST', { itemId: 'D0001' })).status, 201);
    const websitePreview = await (await request('/orders/preview', owner.token, 'POST')).json() as { confirmation_id: string };
    const assistantConfirm = await command('Yes, I confirm');
    assert.deepEqual(assistantConfirm.toolTraces.map(t => t.tool), ['place_order']);
    assert.equal(assistantConfirm.toolTraces[0].arguments.confirmation_id, websitePreview.confirmation_id);
    assert.ok(assistantConfirm.latestOrderId);

    assert.equal((await request('/cart/items', owner.token, 'POST', { itemId: 'D0001' })).status, 201);
    const assistantPreview = await command('Preview my order');
    assert.ok(assistantPreview.confirmationId);
    const websiteConfirm = await request('/orders', owner.token, 'POST', {
      confirmed: true, confirmationId: assistantPreview.confirmationId,
    });
    assert.equal(websiteConfirm.status, 201);

    // Exercise the authenticated Streamable HTTP MCP transport itself.
    const calls: Array<{ name: string; arguments: Record<string, unknown>; result: unknown }> = [];
    const call = async (name: string, args: Record<string, unknown>) => {
      const response = await client.callTool({ name, arguments: args });
      assert.ok(!response.isError, JSON.stringify(response));
      calls.push({ name, arguments: args, result: response.structuredContent });
      return response.structuredContent as Record<string, unknown>;
    };
    await call('add_to_cart', { dish_id: 'D0001', restaurant_id: 'R001', quantity: 1 });
    const viewedCart = await call('view_cart', {});
    assert.equal(viewedCart.itemCount, 1);
    const mcpCheckout = await call('preview_order', {});
    assert.equal(typeof mcpCheckout.confirmation_id, 'string');
    const mcpOrder = await call('place_order', { confirmation_id: mcpCheckout.confirmation_id, confirmed: true });
    assert.equal(mcpOrder.status, 'PLACED');
    assert.equal(mcpOrder.initial_status, 'PLACED');
    console.log('HTTP_MCP_CHECKOUT_TRACE ' + JSON.stringify(calls));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
