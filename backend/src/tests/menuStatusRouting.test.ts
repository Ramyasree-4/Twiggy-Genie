import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assistant from '../routes/assistant.js';
import mcp from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';

test('explicit vegetarian dish request filters a nonvegetarian profile', async () => {
  const { user } = createEvalUser({ city: 'Bengaluru', diet: 'nonveg', allergens: [], budget: 2000 });
  const result = await executeNaturalLanguageCommand('Show vegetarian dishes at R034', 'demo', user.id);
  assert.deepEqual(result.toolTraces.map(t => t.tool), ['get_menu']);
  assert.deepEqual(result.toolTraces[0].arguments, { restaurant_id: 'R034', city: 'Hyderabad', diet: 'veg' });
  const dishes = (result.toolTraces[0].result as { dishes: Array<{ veg_type: string }> }).dishes;
  assert.ok(dishes.length > 0 && dishes.every(d => d.veg_type === 'veg'));
  assert.equal(result.cart.itemCount, 0);
});

test('authenticated menu and allergy questions do not become operating-status answers', async () => {
  const { token } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistant);
  app.use('/mcp', mcp);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  const client = new Client({ name: 'menu-status-regression', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
      requestInit: { headers },
      fetch: async (url, init) => {
        if (typeof init?.body === 'string') {
          const message = JSON.parse(init.body) as { method: string; params?: { name: string; arguments: Record<string, unknown> } };
          if (message.method === 'tools/call' && message.params) calls.push(message.params);
        }
        return fetch(url, init);
      },
    }));
    for (const command of [
      'Is Chaat Darbar 34 open?',
      'Show the menu at Chaat Darbar 34',
      'Show vegetarian dishes at R034',
      'Check peanut safety at R034',
      'Check peanut cross-contamination status at R034',
      'Check dish allergens at R034',
    ]) {
      const response = await fetch(base + '/api/assistant/command', {
        method: 'POST', headers, body: JSON.stringify({ command, provider: 'auto', sessionId: 'menu-status' }),
      });
      assert.equal(response.status, 200);
      const body = await response.json() as { reply: string; cart: { itemCount: number }; toolTraces: Array<{
        tool: string; arguments: Record<string, unknown>; result: {
          dishes: unknown[]; blocked_dishes?: Array<{ safety_status: string; allergens: string[] | null;
            ingredients: string; peanut_cross_contamination: string }>;
        };
      }> };
      assert.equal(body.cart.itemCount, 0);
      if (command.startsWith('Is ')) {
        assert.deepEqual(body.toolTraces, []);
        assert.match(body.reply, /R034.*Hyderabad.*open/);
        continue;
      }
      assert.deepEqual(body.toolTraces.map(t => t.tool), ['get_menu'], command);
      const trace = body.toolTraces[0];
      assert.equal(trace.arguments.restaurant_id, 'R034');
      assert.equal(trace.arguments.city, 'Hyderabad');
      assert.equal(trace.arguments.diet, 'veg');
      assert.equal(trace.arguments.include_blocked, true);
      assert.match(body.reply, /Ingredients:.*Peanut cross-contamination:/);
      // Replay the assistant's actual dispatch arguments over authenticated MCP HTTP.
      const result = await client.callTool({ name: trace.tool, arguments: trace.arguments });
      assert.ok(!result.isError);
      assert.deepEqual(calls.at(-1), { name: 'get_menu', arguments: trace.arguments });
      const data = result.structuredContent as { dishes: unknown[]; blocked_dishes: Array<{
        safety_status: string; allergens: string[] | null; ingredients: string; peanut_cross_contamination: string;
      }> };
      assert.equal(data.dishes.length, trace.result.dishes.length);
      assert.deepEqual(data.blocked_dishes, trace.result.blocked_dishes);
      assert.ok(data.blocked_dishes.length > 0);
      assert.ok(data.blocked_dishes.every(d => d.safety_status !== 'verified_safe' && d.ingredients && d.peanut_cross_contamination));
      console.log('MENU_STATUS_WIRE ' + JSON.stringify({ command, call: calls.at(-1),
        eligible: data.dishes.length, blocked: data.blocked_dishes.length,
        statuses: [...new Set(data.blocked_dishes.map(d => d.safety_status))] }));
    }
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
