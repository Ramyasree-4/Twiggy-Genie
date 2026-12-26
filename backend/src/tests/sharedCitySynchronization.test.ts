import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assistant from '../routes/assistant.js';
import profile from '../routes/user.js';
import restaurants from '../routes/restaurants.js';
import mcp from '../routes/mcp.js';
import { createEvalUser } from '../services/authService.js';
import { getCities } from '../services/restaurantService.js';
import { RESTAURANTS } from '../data/dataset.js';

test('authenticated profile city drives restaurant and assistant requests across all six cities', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/user', profile);
  app.use('/api/restaurants', restaurants);
  app.use('/api/assistant', assistant);
  app.use('/mcp', mcp);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const first = createEvalUser({ diet: 'nonveg', city: 'Bengaluru', allergens: [], budget: 2000 });
  const second = createEvalUser({ diet: 'veg', city: 'Pune', allergens: [], budget: 2000 });
  const request = (token: string, path: string, method = 'GET', body?: unknown) => fetch(base + path, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const ask = async (token: string, command: string, selectedCity?: string | null) => {
    const res = await request(token, '/api/assistant/command', 'POST', { command, selectedCity, provider: 'demo', sessionId: 'same-chat' });
    assert.equal(res.status, 200);
    return await res.json() as { toolTraces: Array<{ tool: string; arguments: Record<string, unknown> }> ; askedClarifyingQuestion?: boolean };
  };
  try {
    for (const city of getCities()) {
      assert.equal((await request(first.token, '/api/user', 'PATCH', { city })).status, 200);
      // A fresh profile read is the same source used after a browser refresh.
      const saved = await (await request(first.token, '/api/user')).json() as { user: { city: string } };
      assert.equal(saved.user.city, city);
      const listing = await (await request(first.token, '/api/restaurants?city=' + city)).json() as { restaurants: Array<{ city: string }> };
      assert.ok(listing.restaurants.length > 0 && listing.restaurants.every(r => r.city === city));
      const response = await ask(first.token, 'Find open restaurants', saved.user.city);
      assert.deepEqual(response.toolTraces.map(t => t.tool), ['search_restaurants']);
      assert.equal(response.toolTraces[0].arguments.city, city);
      console.log('CITY_ASSISTANT_TRACE ' + JSON.stringify({ profileCity: city,
        calls: response.toolTraces.map(({ tool, arguments: args }) => ({ tool, arguments: args })) }));
      const dishes = await ask(first.token, 'Find dosa', saved.user.city);
      assert.equal(dishes.toolTraces[0]?.tool, 'search_dishes');
      assert.equal(dishes.toolTraces[0].arguments.city, city);
      const restaurant = RESTAURANTS.find(r => r.city === city)!;
      const menu = await ask(first.token, 'Show menu for ' + restaurant.id, saved.user.city);
      assert.equal(menu.toolTraces[0]?.tool, 'get_menu');
      assert.equal(menu.toolTraces[0].arguments.city, city);
    }
    await request(first.token, '/api/user', 'PATCH', { city: 'Bengaluru' });
    const explicit = await ask(first.token, 'Find open restaurants in Hyderabad', 'Bengaluru');
    assert.equal(explicit.toolTraces[0].arguments.city, 'Hyderabad');
    assert.equal((await (await request(first.token, '/api/user')).json() as { user: { city: string } }).user.city, 'Bengaluru');
    const all = await ask(first.token, 'Find open restaurants in All Cities', 'All');
    assert.deepEqual(all.toolTraces.map(t => t.arguments.city).sort(), getCities().sort());
    assert.ok(all.toolTraces.every(t => t.tool === 'search_restaurants'));
    const ambiguous = await ask(first.token, 'Across all cities, add chicken biryani to my cart', 'All');
    assert.deepEqual(ambiguous.toolTraces, []);
    assert.equal(ambiguous.askedClarifyingQuestion, true);
    const other = await (await request(second.token, '/api/user')).json() as { user: { city: string } };
    assert.equal(other.user.city, 'Pune');
    const otherSearch = await ask(second.token, 'Find open restaurants', other.user.city);
    assert.equal(otherSearch.toolTraces[0].arguments.city, 'Pune');

    for (const [token, city] of [[first.token, 'Bengaluru'], [second.token, 'Pune']] as const) {
      for (const selected of [undefined, null, '', 'All', city === 'Pune' ? 'Bengaluru' : 'Pune']) {
        const scoped = await ask(token, 'Find vegetarian restaurants', selected);
        assert.deepEqual(scoped.toolTraces.map(t => t.tool), ['search_restaurants']);
        assert.equal(scoped.toolTraces[0].arguments.city, city);
        const rows = (scoped.toolTraces[0] as { result?: { restaurants?: Array<{ city: string }> } }).result?.restaurants;
        assert.ok(rows && rows.length > 0 && rows.every(r => r.city === city));
        console.log('PROFILE_CITY_SEARCH ' + JSON.stringify({ savedCity: city, selectedCity: selected ?? null,
          call: { name: scoped.toolTraces[0].tool, arguments: scoped.toolTraces[0].arguments }, count: rows.length }));
      }
      const wireClient = new Client({ name: 'profile-city-wire-test', version: '1' });
      const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
      await wireClient.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
        fetch: async (url, init) => {
          if (typeof init?.body === 'string') {
            const message = JSON.parse(init.body) as { method: string; params: { name: string; arguments: Record<string, unknown> } };
            if (message.method === 'tools/call') calls.push(message.params);
          }
          return fetch(url, init);
        },
      }));
      try {
        const result = await wireClient.callTool({ name: 'search_restaurants', arguments: { city, diet: 'veg' } });
        assert.ok(!result.isError);
        assert.deepEqual(calls, [{ name: 'search_restaurants', arguments: { city, diet: 'veg' } }]);
        const rows = (result.structuredContent as { restaurants: Array<{ city: string }> }).restaurants;
        assert.ok(rows.length > 0 && rows.every(r => r.city === city));
        console.log('PROFILE_CITY_HTTP_MCP ' + JSON.stringify({ call: calls[0], count: rows.length }));
      } finally { await wireClient.close(); }
    }

    const client = new Client({ name: 'city-sync-wire-test', version: '1' });
    const wire: Array<{ name: string; arguments: unknown }> = [];
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
      requestInit: { headers: { Authorization: `Bearer ${first.token}` } },
      fetch: async (url, init) => {
        if (typeof init?.body === 'string') {
          const message = JSON.parse(init.body) as { method: string; params: { name: string; arguments: unknown } };
          if (message.method === 'tools/call') wire.push(message.params);
        }
        return fetch(url, init);
      },
    }));
    try {
      const result = await client.callTool({ name: 'search_restaurants', arguments: explicit.toolTraces[0].arguments });
      assert.ok(!result.isError);
      assert.equal(wire[0].name, 'search_restaurants');
      assert.equal((wire[0].arguments as { city: string }).city, 'Hyderabad');
      const rows = (result.structuredContent as { restaurants: Array<{ city: string }> }).restaurants;
      assert.ok(rows.length > 0 && rows.every(r => r.city === 'Hyderabad'));
      console.log('CITY_HTTP_MCP_TRACE ' + JSON.stringify({ call: wire[0], count: rows.length }));
    } finally { await client.close(); }
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
