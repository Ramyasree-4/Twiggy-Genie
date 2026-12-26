import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import mcpRoutes from '../routes/mcp.js';

const cities = [...new Set(RESTAURANTS.map(r => r.city))].sort();

test('saved city, explicit city and all-city discovery remain independent of allergy verification', async () => {
  const { user } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const ask = (q: string) => executeNaturalLanguageCommand(q, 'demo', user.id, 'discovery');
  for (const city of cities) {
    const result = await ask(`Find vegetarian restaurants in ${city}.`);
    assert.equal(result.toolTraces.length, 1);
    const trace = result.toolTraces[0];
    assert.equal(trace.tool, 'search_restaurants');
    assert.equal(trace.arguments.city, city);
    const rows = (trace.result as { restaurants: Array<{ city: string; restaurant_id: string }> }).restaurants;
    assert.ok(rows.length > 0, city);
    assert.ok(rows.every(r => r.city === city));
    console.log('CITY_DISCOVERY ' + JSON.stringify({ city, args: trace.arguments, count: rows.length }));
  }
  const saved = await ask('Find vegetarian restaurants.');
  assert.equal(saved.toolTraces[0].arguments.city, 'Bengaluru');
  const all = await ask('Find vegetarian restaurants in all cities.');
  assert.deepEqual(all.toolTraces.map(t => t.arguments.city).sort(), cities);
  const rows = all.toolTraces.flatMap(t => (t.result as { restaurants: Array<{ city: string; restaurant_id: string }> }).restaurants);
  assert.deepEqual([...new Set(rows.map(r => r.city))].sort(), cities);
  assert.equal(new Set(rows.map(r => r.restaurant_id)).size, rows.length);
  assert.equal(user.city, 'Bengaluru');
  assert.deepEqual(user.allergens, ['peanut']);
});

test('operating status and named details do not require allergy verification', async () => {
  const { user } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  for (const q of ['Which restaurants are closed?', 'Show closed restaurants in Bengaluru.',
    'Show restaurants that are not accepting orders.']) {
    const result = await executeNaturalLanguageCommand(q, 'demo', user.id);
    assert.equal(result.toolTraces.length, 0);
    for (const r of RESTAURANTS.filter(r => r.city === 'Bengaluru' && !r.isOpen)) assert.ok(result.reply.includes(r.id));
    assert.doesNotMatch(result.reply, /allerg|cannot verify/i);
  }
  const named = await executeNaturalLanguageCommand('Is Chaat Hub 1 currently open?', 'demo', user.id);
  assert.match(named.reply, /Chaat Hub 1.*R001.*Bengaluru.*open/);
  const details = await executeNaturalLanguageCommand(
    'Search for Chaat Hub 1 in Bengaluru and show its restaurant details.', 'demo', user.id);
  assert.deepEqual(details.toolTraces.map(t => t.tool), ['search_restaurants']);
  assert.equal(details.toolTraces[0].arguments.query, 'Chaat Hub 1');
  assert.match(details.reply, /R001.*Bengaluru/);
});

test('cuisine, rating, price and dish queries apply the requested filters', async () => {
  const { user } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: [], budget: 2000 });
  const ask = (q: string) => executeNaturalLanguageCommand(q, 'demo', user.id);
  const cuisine = await ask('Find vegetarian South Indian restaurants in Hyderabad.');
  assert.equal(cuisine.toolTraces[0].arguments.cuisine, 'south indian');
  const cuisineRows = (cuisine.toolTraces[0].result as { restaurants: Array<{ cuisine: string; city: string }> }).restaurants;
  assert.ok(cuisineRows.length > 0 && cuisineRows.every(r => r.city === 'Hyderabad' && /south indian/i.test(r.cuisine)));
  const rating = await ask('Find restaurants in Bengaluru rated at least 4.5.');
  assert.equal(rating.toolTraces[0].arguments.min_rating, 4.5);
  const ratingRows = (rating.toolTraces[0].result as { restaurants: Array<{ rating: number }> }).restaurants;
  assert.ok(ratingRows.length > 0 && ratingRows.every(r => r.rating >= 4.5));
  const price = await ask('Find vegetarian restaurants in Bengaluru with dishes under ₹300.');
  assert.equal(price.toolTraces[0].arguments.max_price, 300);
  assert.equal(price.toolTraces[0].arguments.price_comparison, 'lt');
  const priceRows = (price.toolTraces[0].result as { restaurants: Array<{ restaurant_id: string }> }).restaurants;
  assert.ok(priceRows.length > 0 && priceRows.every(r => MENU_ITEMS.some(d =>
    d.restaurantId === r.restaurant_id && d.vegType === 'veg' && d.price < 300)));
  const dish = await ask('Find Mysore Masala Dosa in Bengaluru.');
  assert.equal(dish.toolTraces[0].tool, 'search_dishes');
  assert.ok((dish.toolTraces[0].result as { dishes: unknown[] }).dishes.length > 0);
  const allergic = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 }).user;
  const filtered = await executeNaturalLanguageCommand(
    'Find vegetarian South Indian restaurants in Hyderabad.', 'demo', allergic.id);
  const rows = (filtered.toolTraces[0].result as { restaurants: Array<{ matching_dishes_preview?: unknown[] }> }).restaurants;
  assert.ok(rows.length > 0);
  assert.ok(rows.every(r => !r.matching_dishes_preview?.length));
  const unsafeDish = await executeNaturalLanguageCommand('Find Mysore Masala Dosa in Bengaluru.', 'demo', allergic.id);
  assert.equal((unsafeDish.toolTraces[0].result as { dishes: unknown[] }).dishes.length, 0);
  assert.match(unsafeDish.reply, /cannot be confirmed|cannot verify|cannot be verified/i);
});

test('authenticated MCP distinguishes restaurant existence from allergy-safe dishes', async () => {
  const { token } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const app = express();
  app.use('/mcp', mcpRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const client = new Client({ name: 'discovery-regression', version: '1' });
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (url, init) => {
        if (typeof init?.body === 'string') {
          const message = JSON.parse(init.body) as { method: string; params?: { name: string; arguments: Record<string, unknown> } };
          if (message.method === 'tools/call' && message.params) calls.push(message.params);
        }
        return fetch(url, init);
      },
    }));
    const search = await client.callTool({ name: 'search_restaurants', arguments: { city: 'Bengaluru', query: 'Chaat Hub 1' } });
    assert.ok(!search.isError);
    assert.equal((search.structuredContent as { restaurants: Array<{ restaurant_id: string }> }).restaurants[0].restaurant_id, 'R001');
    const namedDish = await client.callTool({ name: 'search_restaurants', arguments: { city: 'Bengaluru', query: 'Peanut Chikki' } });
    assert.ok(!namedDish.isError);
    const matching = (namedDish.structuredContent as { restaurants: Array<{ restaurant_id: string; matching_dishes_preview?: unknown[] }> }).restaurants;
    assert.ok(matching.some(r => r.restaurant_id === 'R007'));
    assert.ok(matching.every(r => !r.matching_dishes_preview?.length));
    const menu = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001', city: 'Bengaluru', include_blocked: true } });
    assert.ok(!menu.isError);
    const data = menu.structuredContent as { dishes: unknown[]; blocked_dishes: Array<{ dish_id: string; safety_status: string }> };
    assert.equal(data.dishes.length, 0);
    assert.ok(data.blocked_dishes.some(d => d.safety_status === 'unknown'));
    const dish = MENU_ITEMS.find(d => d.restaurantId === 'R001' && d.vegType === 'veg')!;
    const add = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });
    assert.ok(add.isError);
    console.log('DISCOVERY_MCP ' + JSON.stringify({ calls, restaurants: 1, eligible: data.dishes.length, add_rejected: add.isError }));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
