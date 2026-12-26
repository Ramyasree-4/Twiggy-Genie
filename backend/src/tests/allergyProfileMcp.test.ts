import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import userRoutes from '../routes/user.js';
import assistantRoutes from '../routes/assistant.js';
import mcpRoutes from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';

test('saved profile changes control allergy labels through authenticated HTTP MCP', async () => {
  const { user, token } = createEvalUser({ diet: 'nonveg', allergens: ['peanut'], city: 'Bengaluru', budget: 2000 });
  const app = express();
  app.use(express.json());
  app.use('/api/user', userRoutes);
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const client = new Client({ name: 'allergy-profile-regression', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers } }));
    for (const allergens of [[], ['peanut']] as string[][]) {
      const saved = await fetch(base + '/api/user', {
        method: 'PATCH', headers, body: JSON.stringify({ allergens }),
      });
      assert.equal(saved.status, 200);
      const statePath = process.env.STATE_PERSISTENCE_FILE;
      assert.ok(statePath, 'Test isolation must provide a persistence file');
      const state = JSON.parse(readFileSync(statePath, 'utf8')) as { users: Array<[string, { id: string; allergens: string[] }]> };
      const profile = state.users.find(([id]) => id === user.id)?.[1];
      assert.ok(profile);
      assert.deepEqual(profile.allergens, allergens);
      console.log('SAVED_ALLERGY_PROFILE ' + JSON.stringify({ user_id: profile.id, saved_allergens: profile.allergens }));

      const response = await client.callTool({ name: 'get_menu', arguments: {
        restaurant_id: 'R007', city: 'Bengaluru', diet: 'veg', include_blocked: true,
      } });
      assert.ok(!response.isError);
      type Dish = { dish_id: string; name: string; safety_status: string; allergens?: string[] };
      const menu = response.structuredContent as { dishes: Dish[]; blocked_dishes: Dish[] };
      if (allergens.length === 0) {
        assert.equal(menu.dishes.length, 21);
        assert.ok(menu.dishes.every(d => d.safety_status === 'not_applicable'));
        assert.ok(menu.dishes.some(d => d.name.includes('Peanut Chikki') && d.allergens?.includes('peanut')));
      } else {
        assert.equal(menu.dishes.length, 0);
        assert.ok(menu.blocked_dishes.some(d => d.name.includes('Peanut Chikki') && d.safety_status === 'contains_allergen'));
        assert.ok(menu.blocked_dishes.some(d => d.name.includes('Rasmalai') && d.safety_status === 'unknown'));
      }
      console.log('ALLERGY_MENU_RESULT ' + JSON.stringify({ saved_allergens: allergens,
        eligible: menu.dishes.length, blocked: menu.blocked_dishes.length,
        statuses: [...new Set([...menu.dishes, ...menu.blocked_dishes].map(d => d.safety_status))] }));
    }
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});

test('removing a saved allergy clears stale assistant restrictions while MCP reads the current profile', async () => {
  const { user, token } = createEvalUser({ diet: 'veg', allergens: ['peanut'], city: 'Hyderabad', budget: 2000 });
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
  const client = new Client({ name: 'updated-profile-cart', version: '1' });
  const chat = async (command: string) => {
    const response = await fetch(base + '/api/assistant/command', {
      method: 'POST', headers, body: JSON.stringify({ command, provider: 'demo', sessionId: 'same-session' }),
    });
    assert.equal(response.status, 200);
    return await response.json() as { reply: string; cart: { itemCount: number }; toolTraces: Array<{
      tool: string; arguments: Record<string, unknown>;
    }> };
  };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers } }));
    const blocked = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0240', quantity: 1 } });
    assert.ok(blocked.isError, 'Unknown peanut safety must be blocked while the allergy is saved');
    const prior = await chat('Find vegetarian dishes without peanuts in Hyderabad');
    assert.deepEqual(prior.toolTraces[0].arguments.exclude_allergens, ['peanut']);
    const saved = await fetch(base + '/api/user', { method: 'PATCH', headers, body: JSON.stringify({ allergens: [] }) });
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json() as { user: { allergens: string[] } }).user.allergens, []);
    const profile = await fetch(base + '/api/user', { headers });
    assert.deepEqual((await profile.json() as { user: { allergens: string[] } }).user.allergens, []);
    const state = JSON.parse(readFileSync(process.env.STATE_PERSISTENCE_FILE!, 'utf8')) as {
      users: Array<[string, { allergens: string[] }]>;
    };
    assert.deepEqual(state.users.find(([id]) => id === user.id)?.[1].allergens, []);
    const next = await chat('Add 1 D0240 to my cart');
    assert.equal(next.cart.itemCount, 1, next.reply);
    const search = await chat('Find vegetarian dishes in Hyderabad');
    assert.equal(search.toolTraces[0].tool, 'search_dishes');
    assert.equal(search.toolTraces[0].arguments.exclude_allergens, undefined);
    const removed = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0240', quantity: 0, allow_zero_remove: true } });
    assert.ok(!removed.isError);
    const added = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0240', quantity: 1 } });
    assert.ok(!added.isError, 'Existing authenticated MCP session must read the updated profile');
    const restored = await fetch(base + '/api/user', {
      method: 'PATCH', headers, body: JSON.stringify({ allergens: ['peanut'] }),
    });
    assert.equal(restored.status, 200);
    const blockedAgain = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0240', quantity: 1 } });
    assert.ok(blockedAgain.isError, 'Unknown safety must remain blocked when peanut is saved again');
    console.log('PROFILE_CART_REFRESH ' + JSON.stringify({ saved_allergens: [], next_search: search.toolTraces[0].arguments,
      before_blocked: blocked.isError, after_blocked: Boolean(added.isError), restored_blocked: blockedAgain.isError }));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
