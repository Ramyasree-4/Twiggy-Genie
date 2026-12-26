import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import mcpRoutes from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { setDishQuantity } from '../services/cartService.js';
import { placeOrderWithConfirmation, previewOrder } from '../services/orderService.js';

test('history and tracking use order tools, including an empty history', async () => {
  const { user, token } = createEvalUser({ city: 'Bengaluru', diet: 'nonveg', allergens: [], budget: 2000 });
  const run = (command: string) => executeNaturalLanguageCommand(command, 'demo', user.id, 'order-history');
  const empty = await run('Show my recent orders and their current statuses');
  assert.deepEqual(empty.toolTraces.map(t => t.tool), ['list_orders']);
  assert.match(empty.reply, /no orders/i);
  setDishQuantity('D0002', 1, user.id);
  const preview = previewOrder(user.id);
  const order = placeOrderWithConfirmation({ userId: user.id, confirmationId: preview.confirmation_id,
    deliveryAddress: 'Indiranagar, Bengaluru' });
  for (const command of ['Show my orders', 'Show my recent orders and their current statuses']) {
    const history = await run(command);
    assert.deepEqual(history.toolTraces.map(t => t.tool), ['list_orders']);
    assert.match(history.reply, new RegExp(order.orderId));
    assert.ok(history.reply.includes(order.status));
  }
  const tracking = await run(`Track order ${order.orderId}`);
  assert.deepEqual(tracking.toolTraces.map(t => t.tool), ['track_order']);
  assert.equal(tracking.toolTraces[0].arguments.order_id, order.orderId);
  assert.ok(tracking.reply.includes(order.status));
  const status = await run('Show my order status');
  assert.deepEqual(status.toolTraces.map(t => t.tool), ['track_order']);
  const other = createEvalUser({ city: 'Bengaluru', diet: 'nonveg', allergens: [], budget: 2000 });
  const otherHistory = await executeNaturalLanguageCommand('Show my orders', 'demo', other.user.id, 'order-history');
  assert.match(otherHistory.reply, /no orders/i);

  const app = express();
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const client = new Client({ name: 'order-history-test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`),
      { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    const history = await client.callTool({ name: 'list_orders', arguments: {} });
    assert.ok(!history.isError);
    const orders = (history.structuredContent as { orders: Array<{ order_id: string; status: string }> }).orders;
    assert.equal(orders[0].order_id, order.orderId);
    assert.equal(orders[0].status, order.status);
    const args = { order_id: order.orderId };
    const tracked = await client.callTool({ name: 'track_order', arguments: args });
    assert.ok(!tracked.isError);
    assert.equal((tracked.structuredContent as { status: string }).status, order.status);
    console.log('ORDER_HISTORY_MCP ' + JSON.stringify({ list_orders: {}, track_order: args, status: order.status }));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
