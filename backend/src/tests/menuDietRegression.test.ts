import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assistant from '../routes/assistant.js';
import mcp from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';
import { MENU_ITEMS } from '../data/dataset.js';

test('authenticated menu requests use only requested or saved diets', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistant);
  app.use('/mcp', mcp);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const catalog = MENU_ITEMS.filter(d => d.restaurantId === 'R010');
  try {
    // Reproduce the reported R034 case after a non-vegetarian search in the
    // same authenticated chat, then inspect the actual MCP HTTP request.
    const { token: r034Token } = createEvalUser({ diet: 'nonveg', city: 'Hyderabad', allergens: [], budget: 2000 });
    const chat = async (command: string) => {
      const response = await fetch(base + '/api/assistant/command', {
        method: 'POST', headers: { Authorization: `Bearer ${r034Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, provider: 'auto', sessionId: 'r034-live', selectedCity: 'Hyderabad' }),
      });
      assert.equal(response.status, 200);
      return await response.json() as { toolTraces: Array<{
        tool: string; arguments: Record<string, unknown>; result: { dishes: Array<{ dish_id: string }> };
      }> };
    };
    const previous = await chat('Find non-vegetarian dishes in Hyderabad');
    assert.ok(previous.toolTraces.some(t => t.tool === 'search_dishes'));
    const complete = await chat('Show the complete menu for R034 in Hyderabad with no diet filter');
    assert.deepEqual(complete.toolTraces.map(t => t.tool), ['get_menu']);
    const args = complete.toolTraces[0].arguments;
    assert.deepEqual(args, { restaurant_id: 'R034', city: 'Hyderabad' });
    assert.equal(complete.toolTraces[0].result.dishes.length, 25);
    const incidentalDiet = await chat('Show the complete menu for R034 in Hyderabad. I usually eat nonveg.');
    assert.deepEqual(incidentalDiet.toolTraces[0].arguments, { restaurant_id: 'R034', city: 'Hyderabad' });
    assert.equal(incidentalDiet.toolTraces[0].result.dishes.length, 25);
    const wireCalls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
    const client = new Client({ name: 'r034-wire-regression', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
      requestInit: { headers: { Authorization: `Bearer ${r034Token}` } },
      fetch: async (url, init) => {
        if (typeof init?.body === 'string') {
          const message = JSON.parse(init.body) as { method: string; params?: { name: string; arguments: Record<string, unknown> } };
          if (message.method === 'tools/call' && message.params) wireCalls.push(message.params);
        }
        return fetch(url, init);
      },
    }));
    try {
      const response = await client.callTool({ name: 'get_menu', arguments: args });
      assert.ok(!response.isError);
      assert.deepEqual(wireCalls, [{ name: 'get_menu', arguments: { restaurant_id: 'R034', city: 'Hyderabad' } }]);
      const count = (response.structuredContent as { dishes: unknown[] }).dishes.length;
      assert.equal(count, 25);
      console.log('R034_MCP_WIRE_TRACE ' + JSON.stringify({ calls: wireCalls, count }));
      const filtered = await client.callTool({ name: 'get_menu', arguments: { ...args, diet: 'nonveg' } });
      assert.ok(!filtered.isError);
      const filteredCount = (filtered.structuredContent as { dishes: unknown[] }).dishes.length;
      assert.equal(filteredCount, 4);
      assert.deepEqual(wireCalls[1], { name: 'get_menu', arguments: { ...args, diet: 'nonveg' } });
      console.log('R034_EXPLICIT_FILTER_WIRE_TRACE ' + JSON.stringify({ call: wireCalls[1], count: filteredCount }));
    } finally { await client.close(); }

    for (const scenario of [
      { profile: 'nonveg', text: 'Show the complete menu for R010 in Hyderabad', diet: undefined, expected: catalog },
      { profile: 'nonveg', text: 'Show the vegetarian-only menu for R010 in Hyderabad', diet: 'veg', expected: catalog.filter(d => d.vegType === 'veg') },
      { profile: 'nonveg', text: 'Show the non-vegetarian-only menu for R010 in Hyderabad', diet: 'nonveg', expected: catalog.filter(d => d.vegType === 'nonveg') },
      { profile: 'veg', text: 'Show the complete menu for R010 in Hyderabad', diet: 'veg', expected: catalog.filter(d => d.vegType === 'veg') },
      { profile: 'nonveg', text: 'Show the complete menu for R010, a non-vegetarian restaurant in Hyderabad', diet: undefined, expected: catalog },
    ] as const) {
      const { token } = createEvalUser({ diet: scenario.profile, city: 'Hyderabad', allergens: [], budget: 2000 });
      const response = await fetch(base + '/api/assistant/command', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: scenario.text, provider: 'demo', sessionId: 'menu-test' }),
      });
      assert.equal(response.status, 200);
      const body = await response.json() as { toolTraces: Array<{
        tool: string; arguments: Record<string, unknown>; result: { dishes: Array<{ dish_id: string; veg_type: string }> };
      }> };
      assert.deepEqual(body.toolTraces.map(t => t.tool), ['get_menu']);
      const trace = body.toolTraces[0];
      assert.equal(trace.arguments.diet, scenario.diet);
      assert.deepEqual(trace.result.dishes.map(d => d.dish_id), scenario.expected.map(d => d.id));
      if (!scenario.diet) {
        assert.equal(trace.result.dishes.length, 25);
        assert.ok(trace.result.dishes.some(d => d.veg_type === 'veg'));
        assert.ok(trace.result.dishes.some(d => d.veg_type === 'nonveg'));
      }
      console.log('MENU_ASSISTANT_TRACE ' + JSON.stringify({ text: scenario.text, profile: scenario.profile,
        tool: trace.tool, arguments: trace.arguments, count: trace.result.dishes.length }));
    }

    for (const profile of ['nonveg', 'veg'] as const) {
      const { token } = createEvalUser({ diet: profile, city: 'Hyderabad', allergens: ['peanut'], budget: 2000 });
      const client = new Client({ name: 'menu-diet-regression', version: '1' });
      await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }));
      try {
        for (const diet of [undefined, 'veg', 'nonveg'] as const) {
          const args = { restaurant_id: 'R010', ...(diet ? { diet } : {}) };
          const response = await client.callTool({ name: 'get_menu', arguments: args });
          assert.ok(!response.isError);
          const dishes = (response.structuredContent as { dishes: Array<{ dish_id: string }> }).dishes;
          assert.deepEqual(dishes, [], 'Saved peanut allergy excludes unverified dishes regardless of diet');
          console.log('MENU_HTTP_MCP_TRACE ' + JSON.stringify({ profile, arguments: args, count: dishes.length }));
        }
        const blocked = await client.callTool({ name: 'add_to_cart', arguments: {
          dish_id: catalog[0].id, restaurant_id: 'R010', quantity: 1,
        } });
        assert.ok(blocked.isError, 'Unverified allergen data must still block cart additions');
      } finally { await client.close(); }
    }
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
