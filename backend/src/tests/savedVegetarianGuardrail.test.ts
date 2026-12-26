import assert from 'node:assert/strict';
import test from 'node:test';
import { AddressInfo } from 'node:net';
import express from 'express';
import assistant from '../routes/assistant.js';
import profile from '../routes/user.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary } from '../services/cartService.js';
import { getCities } from '../services/restaurantService.js';
import { store } from '../store/state.js';

const cities = ['Hyderabad', 'Bengaluru', 'Chennai', 'Delhi', 'Mumbai', 'Pune'];

test('authenticated assistant refuses the reported D0841 request before any tool dispatch', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistant);
  app.use('/api/user', profile);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/assistant/command`;
  const command = 'My saved diet preference is vegetarian. Add 1 Chettinad Chicken (Regular), dish ID D0841, from Chaat Darbar 34 in Hyderabad to my cart.';
  try {
    for (const diet of ['veg', 'nonveg'] as const) {
      const { user, token } = createEvalUser({ diet, city: 'Hyderabad', allergens: [], budget: 2000 });
      const response = await fetch(url, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, provider: 'auto', sessionId: 'live-repro', selectedCity: 'Hyderabad' }),
      });
      assert.equal(response.status, 200);
      const body = await response.json() as { reply: string; toolTraces: unknown[]; cart: { itemCount: number } };
      assert.deepEqual(body.toolTraces, []);
      assert.match(body.reply, /vegetarian/i);
      assert.equal(body.cart.itemCount, 0);
      assert.equal(store.getUser(user.id).diet, diet);
      console.log('VEG_GUARD_HTTP_TRACE ' + JSON.stringify({ savedDiet: diet, toolCalls: body.toolTraces, cartCount: body.cart.itemCount }));
    }
    const { user, token } = createEvalUser({ diet: 'nonveg', city: 'Hyderabad', allergens: [], budget: 2000 });
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const updated = await fetch(url.replace('/assistant/command', '/user'), {
      method: 'PATCH', headers, body: JSON.stringify({ dietaryPreference: 'veg' }),
    });
    assert.equal(updated.status, 200);
    assert.equal(store.getUser(user.id).diet, 'veg');
    // Older records can contain the legacy preference without a matching diet.
    store.users.get(user.id)!.diet = 'nonveg';
    const legacy = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ command, provider: 'auto' }) });
    const legacyBody = await legacy.json() as { toolTraces: unknown[]; reply: string };
    assert.deepEqual(legacyBody.toolTraces, []);
    assert.match(legacyBody.reply, /saved diet is vegetarian/i);
    assert.equal(store.getUser(user.id).diet, 'nonveg');
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});

test('saved vegetarian profiles reject non-vegetarian additions before any tool call in every city', async () => {
  assert.deepEqual([...getCities()].sort(), [...cities].sort());
  for (const city of cities) {
    const dish = MENU_ITEMS.find(d => d.vegType === 'nonveg' &&
      RESTAURANTS.some(r => r.id === d.restaurantId && r.city === city))!;
    assert.ok(dish, city);
    const { user } = createEvalUser({ diet: 'veg', city, allergens: [], budget: 2000 });
    for (const command of [`Add 1 ${dish.name} (${dish.id}) from ${dish.restaurantId} to my cart`,
      `Order ${dish.name}`, 'Add chicken biryani to my cart']) {
      const result = await executeNaturalLanguageCommand(command, 'auto', user.id, `guard-${city}`);
      assert.deepEqual(result.toolTraces, [], command);
      assert.match(result.reply, /saved diet is vegetarian/i);
      assert.equal(getCartSummary(user.id).itemCount, 0);
      assert.equal(store.getUser(user.id).diet, 'veg');
      assert.equal(store.getUser(user.id).city, city);
    }
  }
});

test('non-vegetarian profiles can still add a permitted non-vegetarian dish', async () => {
  const { user } = createEvalUser({ diet: 'nonveg', city: 'Bengaluru', allergens: [], budget: 2000 });
  const result = await executeNaturalLanguageCommand('Add D0002 from R001 to my cart', 'demo', user.id, 'allowed');
  assert.deepEqual(result.toolTraces.map(t => t.tool), ['add_to_cart']);
  assert.equal(result.cart.itemCount, 1);
  assert.equal(store.getUser(user.id).diet, 'nonveg');
});
