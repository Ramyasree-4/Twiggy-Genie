import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import mcp from '../routes/mcp.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { filterRestaurantsByRating } from '../services/restaurantService.js';

test('restaurant ratings and verified dish prices are independently filtered and joined', async () => {
  const { user } = createEvalUser({ city: 'Bengaluru', diet: 'nonveg', allergens: [], budget: 2000 });
  setDishQuantity('D0001', 1, user.id);
  const before = structuredClone(getCartSummary(user.id));
  const result = await executeNaturalLanguageCommand(
    'Find restaurants rated at least 4.0 with vegetarian dishes below ₹300 in Bengaluru.', 'demo', user.id);
  const [restaurant, ...dishCalls] = result.toolTraces;
  assert.equal(restaurant.tool, 'search_restaurants');
  assert.equal(restaurant.arguments.min_rating, 4);
  assert.equal(restaurant.arguments.min_rating_exclusive, false);
  assert.equal(restaurant.arguments.max_price, undefined);
  assert.ok(dishCalls.length > 0);
  const candidates = (restaurant.result as { restaurants: Array<{ restaurant_id: string; rating: number }> }).restaurants;
  assert.ok(candidates.length > 0 && candidates.every(r => r.rating >= 4));
  for (const call of dishCalls) {
    assert.equal(call.tool, 'search_dishes');
    assert.equal(call.arguments.city, 'Bengaluru');
    assert.equal(call.arguments.diet, 'veg');
    assert.equal(call.arguments.max_price, 300);
    assert.equal(call.arguments.price_comparison, 'lt');
    assert.equal(call.arguments.min_rating, undefined, 'Dish rating must not replace restaurant rating');
    const dishes = (call.result as { dishes: Array<{ dish_id: string; restaurant_id: string; price: number; veg_type: string }> }).dishes;
    for (const dish of dishes) {
      assert.ok(dish.price < 300 && dish.veg_type === 'veg');
      const source = MENU_ITEMS.find(d => d.id === dish.dish_id)!;
      assert.equal(source.restaurantId, dish.restaurant_id);
    }
  }
  assert.match(result.reply, /have matching dishes/);
  assert.deepEqual(getCartSummary(user.id), before);
  assert.ok(result.toolTraces.every(t => !['add_to_cart', 'preview_order', 'place_order'].includes(t.tool)));
});

test('exclusive restaurant ratings and saved peanut restrictions cannot produce unsafe matches', async () => {
  const { user } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const result = await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Bengaluru rated above 4.0 with dishes under ₹300.', 'demo', user.id);
  const [restaurant, dish] = result.toolTraces;
  assert.equal(restaurant.arguments.min_rating_exclusive, true);
  assert.equal(restaurant.arguments.max_price, undefined);
  assert.ok((restaurant.result as { restaurants: Array<{ restaurant_id: string; rating: number }> }).restaurants
    .every(r => r.rating > 4 && RESTAURANTS.some(source => source.id === r.restaurant_id && source.rating === r.rating)));
  assert.equal(dish.tool, 'search_dishes');
  assert.deepEqual(dish.arguments.exclude_allergens, ['peanut']);
  assert.equal((dish.result as { dishes: unknown[] }).dishes.length, 0);
  assert.match(result.reply, /meet the rating\. Matching eligible dishes: 0/i);
  assert.deepEqual(user.allergens, ['peanut']);
  assert.equal(result.cart.itemCount, 0);
});

test('Test 9 applies an inclusive restaurant rating and separate peanut-safe dish search in Hyderabad', async () => {
  const { user, token } = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: ['peanut'], budget: 2000 });
  const result = await executeNaturalLanguageCommand(
    'Find vegetarian restaurants in Hyderabad with a minimum rating of 4.0 and dishes below ₹300.', 'auto', user.id);
  const [restaurant, dish] = result.toolTraces;
  assert.equal(restaurant.tool, 'search_restaurants');
  assert.equal(restaurant.arguments.min_rating, 4);
  assert.equal(restaurant.arguments.min_rating_exclusive, false);
  assert.equal(restaurant.arguments.max_price, undefined);
  assert.equal(dish.tool, 'search_dishes');
  assert.equal(dish.arguments.city, 'Hyderabad');
  assert.equal(dish.arguments.diet, 'veg');
  assert.equal(dish.arguments.max_price, 300);
  assert.equal(dish.arguments.price_comparison, 'lt');
  assert.deepEqual(dish.arguments.exclude_allergens, ['peanut']);
  assert.deepEqual(filterRestaurantsByRating([{ rating: 3.9 }, { rating: 4 }, { rating: 4.1 }], 4),
    [{ rating: 4 }, { rating: 4.1 }]);
  assert.match(result.reply, /Matching eligible dishes: 0/);
  assert.match(result.reply, /unknown safety are excluded/);

  const app = express();
  app.use('/mcp', mcp);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const client = new Client({ name: 'test-nine-filters', version: '1' });
  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  try {
    await client.connect(new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
        fetch: async (url, init) => {
          if (typeof init?.body === 'string') {
            const message = JSON.parse(init.body) as { method: string; params?: { name: string; arguments: Record<string, unknown> } };
            if (message.method === 'tools/call' && message.params) calls.push(message.params);
          }
          return fetch(url, init);
        },
      }));
    const counts: number[] = [];
    for (const trace of [restaurant, dish]) {
      const response = await client.callTool({ name: trace.tool, arguments: trace.arguments });
      assert.ok(!response.isError);
      if (trace.tool === 'search_restaurants') {
        const rows = (response.structuredContent as { restaurants: Array<{ rating: number; city: string }> }).restaurants;
        assert.ok(rows.every(r => r.rating >= 4 && r.city === 'Hyderabad'));
        counts.push(rows.length);
      } else {
        const rows = (response.structuredContent as { dishes: unknown[] }).dishes;
        assert.equal(rows.length, 0);
        counts.push(rows.length);
      }
    }
    assert.deepEqual(calls, [restaurant, dish].map(t => ({ name: t.tool, arguments: t.arguments })));
    console.log('TEST9_MCP ' + JSON.stringify({ calls, counts }));
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});

test('authenticated MCP dish pagination preserves price and diet filters', async () => {
  const { token } = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: [], budget: 2000 });
  const app = express();
  app.use('/mcp', mcp);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const client = new Client({ name: 'dish-filter-regression', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`),
      { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    const args = { city: 'Bengaluru', diet: 'veg', max_price: 300, price_comparison: 'lt', limit: 5 };
    const ids: string[] = [];
    for (const offset of [0, 5]) {
      const response = await client.callTool({ name: 'search_dishes', arguments: { ...args, offset } });
      assert.ok(!response.isError);
      const dishes = (response.structuredContent as { dishes: Array<{ dish_id: string; price: number; veg_type: string }> }).dishes;
      assert.equal(dishes.length, 5);
      assert.ok(dishes.every(d => d.price < 300 && d.veg_type === 'veg'));
      ids.push(...dishes.map(d => d.dish_id));
    }
    assert.equal(new Set(ids).size, 10);
  } finally {
    await client.close();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
