import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import userRoutes from '../routes/user.js';
import assistantRoutes from '../routes/assistant.js';
import mcpRoutes from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';

test('authenticated searches follow current profile and temporary diet stays local', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/user', userRoutes);
  app.use('/api/assistant', assistantRoutes);
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const first = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const second = createEvalUser({ city: 'Chennai', diet: 'nonveg', allergens: [], budget: 2000 });
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  const chat = async (token: string, command: string, sessionId: string) => {
    const res = await fetch(base + '/api/assistant/command', { method: 'POST', headers: headers(token),
      body: JSON.stringify({ command, provider: 'demo', sessionId }) });
    assert.equal(res.status, 200);
    return await res.json() as { toolTraces: Array<{ tool: string; arguments: Record<string, unknown> }> };
  };
  const client = new Client({ name: 'diet-profile-test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: headers(first.token) } }));
    for (const [account, diet, city] of [[first, 'veg', 'Bengaluru'], [second, 'nonveg', 'Chennai']] as const) {
      for (const [command, tool] of [['Find restaurants', 'search_restaurants'], ['Find dosa', 'search_dishes']] as const) {
        const result = await chat(account.token, command, 'diet-session');
        const trace = result.toolTraces.find(t => t.tool === tool);
        assert.ok(trace, JSON.stringify(result.toolTraces));
        assert.equal(trace.arguments.diet, diet);
        assert.equal(trace.arguments.city, city);
        assert.deepEqual(trace.arguments.exclude_allergens ?? [], account === first ? ['peanut'] : []);
        console.log('DIET_SEARCH_TRACE ' + JSON.stringify({ tool, args: trace.arguments }));
      }
    }
    const temporary = await chat(first.token, 'Find non-vegetarian dishes', 'diet-session');
    assert.equal(temporary.toolTraces.find(t => t.tool === 'search_dishes')?.arguments.diet, 'nonveg');
    const profile = await fetch(base + '/api/user', { headers: headers(first.token) });
    assert.equal((await profile.json() as { user: { diet: string } }).user.diet, 'veg');
    const saved = await fetch(base + '/api/user', { method: 'PATCH', headers: headers(first.token),
      body: JSON.stringify({ diet: 'nonveg' }) });
    assert.equal(saved.status, 200);
    const next = await chat(first.token, 'Find dosa', 'diet-session');
    assert.equal(next.toolTraces.find(t => t.tool === 'search_dishes')?.arguments.diet, 'nonveg');
    for (const name of ['search_restaurants', 'search_dishes'] as const) {
      const result = await client.callTool({ name, arguments: { city: 'Bengaluru' } });
      assert.ok(!result.isError);
      const content = result.structuredContent as { applied_filters: { diet: string; exclude_allergens: string[] } };
      assert.equal(content.applied_filters.diet, 'nonveg');
      assert.deepEqual(content.applied_filters.exclude_allergens, ['peanut']);
    }
    const clearAllergy = await fetch(base + '/api/user', { method: 'PATCH', headers: headers(first.token),
      body: JSON.stringify({ allergens: [] }) });
    assert.equal(clearAllergy.status, 200);
    const added = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } });
    assert.ok(!added.isError, JSON.stringify(added.content));
    const changeDiet = await fetch(base + '/api/user', { method: 'PATCH', headers: headers(first.token),
      body: JSON.stringify({ diet: 'veg' }) });
    assert.equal(changeDiet.status, 200);
    const preview = await client.callTool({ name: 'preview_order', arguments: {} });
    assert.ok(preview.isError, 'Checkout must revalidate the current saved diet');
    const rejected = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } });
    assert.ok(rejected.isError, 'Cart additions must revalidate the current saved diet');
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
