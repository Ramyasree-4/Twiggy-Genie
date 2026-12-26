import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServerForUser } from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';
import { getOrders } from '../services/orderService.js';

test('MCP checkout requires a valid single-use preview', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const server = createMcpServerForUser(user.id, 'test-session');
  const client = new Client({ name: 'checkout-test', version: '1' });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      return { isError: 'isError' in result && Boolean(result.isError), structuredContent: result.structuredContent as Record<string, unknown> | undefined };
    };
    const added = await call('add_to_cart', { dish_id: 'D0001', quantity: 1 });
    assert.ok(!added.isError);
    const cart = await call('view_cart', {});
    assert.equal(cart.structuredContent?.itemCount, 1);
    const missing = await call('place_order', {});
    assert.ok(missing.isError);
    assert.equal(getOrders(user.id).length, 0);
    const preview = await call('preview_order', {});
    const id = preview.structuredContent?.confirmation_id;
    assert.equal(typeof id, 'string');
    assert.equal(getOrders(user.id).length, 0);
    const unconfirmed = await call('place_order', { confirmation_id: id });
    assert.ok(unconfirmed.isError);
    assert.equal(getOrders(user.id).length, 0);
    const invalid = await call('place_order', { confirmation_id: 'invalid', confirmed: true });
    assert.ok(invalid.isError);
    assert.equal(getOrders(user.id).length, 0);
    const placed = await call('place_order', { confirmation_id: id, confirmed: true });
    assert.ok(!placed.isError);
    assert.equal(placed.structuredContent?.status, 'PLACED');
    assert.equal(placed.structuredContent?.restaurant, 'Chaat Hub 1');
    assert.equal(placed.structuredContent?.total, 343);
    assert.equal(getOrders(user.id).length, 1);
    if (process.env.TRACE_CHECKOUT_MCP) {
      console.log(JSON.stringify({ add_to_cart: added.structuredContent, view_cart: cart.structuredContent,
        preview_order: preview.structuredContent, unconfirmed_rejected: unconfirmed.isError,
        place_order: placed.structuredContent }, null, 2));
    }
    assert.ok((await call('place_order', { confirmation_id: id, confirmed: true })).isError);
    assert.equal(getOrders(user.id).length, 1);
  } finally {
    await client.close();
    await server.close();
  }
});
