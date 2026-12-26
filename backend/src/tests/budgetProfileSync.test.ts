import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import userRoutes from '../routes/user.js';
import assistantRoutes from '../routes/assistant.js';
import mcpRoutes from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';

test('saved budget remains authoritative for priced dishes and authenticated cart requests', async () => {
  const { user, token } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: [], budget: 2000 });
  const app = express();
  app.use(express.json());
  app.use('/api/user', userRoutes);
  app.use('/api/assistant', assistantRoutes);
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const client = new Client({ name: 'budget-profile-regression', version: '1' });
  const saveBudget = async (budget: number) => {
    const response = await fetch(base + '/api/user', { method: 'PATCH', headers, body: JSON.stringify({ budget }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json() as { user: { budget: number } }).user.budget, budget);
  };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers } }));
    const chat = await fetch(base + '/api/assistant/command', {
      method: 'POST', headers, body: JSON.stringify({ command: 'Add 5 D0001 (₹343 each) to my cart',
        provider: 'demo', sessionId: 'budget-session' }),
    });
    assert.equal(chat.status, 200);
    const body = await chat.json() as { reply: string; cart: { total: number; itemCount: number } };
    assert.equal(body.cart.itemCount, 5, body.reply);
    assert.equal(body.cart.total, 1715);
    const removed = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 0, allow_zero_remove: true } });
    assert.ok(!removed.isError);
    const temporary = await fetch(base + '/api/assistant/command', {
      method: 'POST', headers, body: JSON.stringify({ command: 'My budget is ₹1000',
        provider: 'demo', sessionId: 'budget-session' }),
    });
    assert.equal(temporary.status, 200);
    for (const budget of [1000, 2000]) {
      await saveBudget(budget);
      const response = await fetch(base + '/api/user', { headers });
      assert.equal((await response.json() as { user: { budget: number } }).user.budget, budget);
      const state = JSON.parse(readFileSync(process.env.STATE_PERSISTENCE_FILE!, 'utf8')) as {
        users: Array<[string, { budget: number }]>;
      };
      assert.equal(state.users.find(([id]) => id === user.id)?.[1].budget, budget);
      if (budget === 1000) {
        const restricted = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 5 } });
        assert.ok(restricted.isError);
        assert.match(JSON.stringify(restricted.content), /1715\.00.*1000\.00/);
      }
    }
    const refreshedChat = await fetch(base + '/api/assistant/command', {
      method: 'POST', headers, body: JSON.stringify({ command: 'Add 5 D0001 to my cart',
        provider: 'demo', sessionId: 'budget-session' }),
    });
    assert.equal((await refreshedChat.json() as { cart: { total: number } }).cart.total, 1715);
    const clear = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 0, allow_zero_remove: true } });
    assert.ok(!clear.isError);
    const five = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 5 } });
    assert.ok(!five.isError);
    const cart = five.structuredContent as { total: number; profile_budget: number };
    assert.equal(cart.total, 1715);
    assert.equal(cart.profile_budget, 2000);
    const six = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 6 } });
    assert.ok(six.isError);
    assert.match(JSON.stringify(six.content), /2058\.00.*2000\.00/);
    console.log('BUDGET_PROFILE_MCP ' + JSON.stringify({ profile_budget: cart.profile_budget,
      five_total: cart.total, six_rejected: six.isError }));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
