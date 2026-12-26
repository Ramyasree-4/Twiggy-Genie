import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import mcp from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';

test('submission demo exercises all nine tools through authenticated Streamable HTTP', async () => {
  const app = express();
  app.use(express.json());
  app.use('/mcp', mcp);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const { token } = createEvalUser({ diet: 'veg', city: 'Hyderabad', allergens: [], budget: 2000 });
  const client = new Client({ name: 'submission-demo', version: '1' });
  const calls: Array<{ name: string; arguments: Record<string, unknown>; result: unknown }> = [];
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    const call = async (name: string, args: Record<string, unknown>) => {
      const response = await client.callTool({ name, arguments: args });
      assert.ok(!response.isError, JSON.stringify(response));
      const result = response.structuredContent as Record<string, unknown>;
      calls.push({ name, arguments: args, result });
      return result;
    };
    const restaurants = await call('search_restaurants', { city: 'Hyderabad', diet: 'veg', limit: 3 });
    assert.equal((restaurants.restaurants as unknown[]).length, 3);
    const dishes = await call('search_dishes', { city: 'Hyderabad', diet: 'veg', query: 'Mysore Masala Dosa', limit: 3 });
    assert.ok((dishes.dishes as unknown[]).length > 0);
    const menu = await call('get_menu', { restaurant_id: 'R034', city: 'Hyderabad' });
    assert.ok((menu.dishes as Array<{ dish_id: string }>).some(d => d.dish_id === 'D0827'));
    await call('add_to_cart', { dish_id: 'D0827', restaurant_id: 'R034', quantity: 1 });
    assert.equal((await call('view_cart', {})).itemCount, 1);
    const preview = await call('preview_order', {});
    assert.equal(typeof preview.confirmation_id, 'string');
    const order = await call('place_order', { confirmation_id: preview.confirmation_id, confirmed: true });
    assert.equal(order.status, 'PLACED');
    await call('track_order', { order_id: order.order_id });
    const cancelled = await call('cancel_order', { order_id: order.order_id });
    assert.equal(cancelled.status, 'CANCELLED');
    console.log('SUBMISSION_MCP_TRACE ' + JSON.stringify(calls.map(({ name, arguments: args, result }) => {
      const r = result as Record<string, unknown>;
      return { name, arguments: args, result: {
        ...(Array.isArray(r.restaurants) ? { count: r.restaurants.length } : {}),
        ...(Array.isArray(r.dishes) ? { count: r.dishes.length } : {}),
        ...(r.itemCount !== undefined ? { itemCount: r.itemCount, total: r.total } : {}),
        ...(r.confirmation_id ? { confirmation_id: r.confirmation_id } : {}),
        ...(r.order_id ? { order_id: r.order_id } : {}),
        ...(r.status ? { status: r.status } : {}),
      } };
    })));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
