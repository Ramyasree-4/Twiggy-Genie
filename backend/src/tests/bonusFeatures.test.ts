import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import cartRoutes from '../routes/cart.js';
import suggestionRoutes from '../routes/suggestions.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { setDishQuantity } from '../services/cartService.js';
import { normalizeNaturalLanguageInput } from '../services/intentRouter.js';
import { saveGroupPlan } from '../services/groupOrderService.js';
import { placeOrderWithConfirmation, previewOrder } from '../services/orderService.js';
import { classifyWeather, currentWeather, foodSuggestions, mealPeriod } from '../services/foodSuggestionsService.js';
import { store } from '../store/state.js';

test('Hinglish discovery and negation use the guarded intent path', async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 500 });
  assert.match(normalizeNaturalLanguageInput('order mat karo'), /do not place order/);
  const found = await executeNaturalLanguageCommand('Mujhe Hyderabad mein shakahari dosa 250 se kam chahiye', 'demo', user.id, 'hinglish');
  assert.ok(found.toolTraces.some(t => t.tool === 'search_dishes'));
  const search = found.toolTraces.find(t => t.tool === 'search_dishes')!;
  assert.equal(search.arguments.city, 'Hyderabad');
  assert.equal(search.arguments.diet, 'veg');
  assert.equal(search.arguments.max_price, 250);
  assert.ok(found.toolTraces.every(t => !['add_to_cart', 'preview_order', 'place_order'].includes(t.tool)));
  assert.equal(found.cart.itemCount, 0);
  assert.match(found.reply, /Yeh options/);
  const declined = await executeNaturalLanguageCommand('order mat karo', 'demo', user.id, 'hinglish');
  assert.ok(declined.toolTraces.every(t => t.tool !== 'place_order'));
});

test('Group split persists for the host, invalidates previews and survives into a confirmed order', () => {
  const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const other = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 }).user;
  const cart = setDishQuantity('D0001', 2, user.id);
  const old = previewOrder(user.id);
  const plan = { participants: ['Asha', 'Ravi'], allocations: { [cart.items[0].cartItemId]: ['Asha', 'Ravi'] } };
  assert.throws(() => saveGroupPlan(user.id, { ...plan, participants: ['Asha', 'asha'] }));
  const shares = saveGroupPlan(user.id, plan);
  assert.equal(shares.reduce((sum, s) => sum + s.amount, 0), cart.total);
  assert.equal(store.groupPlans.has(other.id), false);
  assert.throws(() => placeOrderWithConfirmation({ userId: user.id, confirmationId: old.confirmation_id }));
  const preview = previewOrder(user.id);
  assert.deepEqual(preview.groupShares, shares);
  const order = placeOrderWithConfirmation({ userId: user.id, confirmationId: preview.confirmation_id });
  assert.deepEqual(order.groupShares, shares);
  assert.equal(store.groupPlans.has(user.id), false);
  const next = setDishQuantity('D0001', 2, user.id);
  saveGroupPlan(user.id, { ...plan, allocations: { [next.items[0].cartItemId]: ['Asha', 'Ravi'] } });
  setDishQuantity('D0001', 1, user.id);
  assert.equal(store.groupPlans.has(user.id), false);
});

test('Time and weather suggestions respect profile restrictions and handle weather outages', async () => {
  const dinner = new Date('2026-01-01T15:00:00Z');
  assert.equal(mealPeriod(dinner), 'dinner');
  assert.equal(mealPeriod(new Date('2026-01-01T02:00:00Z')), 'breakfast');
  assert.equal(classifyWeather(61, 35), 'rain');
  assert.equal(classifyWeather(0, 35), 'hot');
  assert.equal(await currentWeather('Bengaluru', (async () => { throw new Error('offline'); }) as typeof fetch), null);
  const weatherResponse = (async () => new Response(JSON.stringify({ current: { temperature_2m: 34, weather_code: 0 } }))) as typeof fetch;
  assert.equal(await currentWeather('Bengaluru', weatherResponse), 'hot');
  const { user } = createEvalUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 250 });
  const result = foodSuggestions(user, 'Bengaluru', 'rain', dinner);
  assert.equal(result.period, 'dinner');
  assert.equal(result.weather, 'rain');
  assert.equal(result.dishes.length, 0, 'Unverified dishes must remain excluded');
  const unrestricted = foodSuggestions({ ...user, allergens: [] }, 'Bengaluru', 'hot', dinner);
  assert.ok(unrestricted.dishes.length > 0);
  assert.ok(unrestricted.dishes.every(d => d.price <= 250));
});

test('Group and suggestion HTTP routes use the signed-in host and preserve restrictions', async () => {
  const host = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
  const other = createEvalUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
  const cart = setDishQuantity('D0001', 2, host.user.id);
  const app = express();
  app.use(express.json()); app.use('/cart', cartRoutes); app.use('/suggestions', suggestionRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  try {
    const save = await fetch(base + '/cart/group', { method: 'PUT', headers: headers(host.token), body: JSON.stringify({
      participants: ['Asha', 'Ravi'], allocations: { [cart.items[0].cartItemId]: ['Asha', 'Ravi'] },
    }) });
    assert.equal(save.status, 200);
    const otherPlan = await fetch(base + '/cart/group', { headers: headers(other.token) });
    assert.equal((await otherPlan.json() as { plan: unknown }).plan, null);
    const suggestions = await fetch(base + '/suggestions?city=Bengaluru&weather=rain', { headers: headers(other.token) });
    assert.equal(suggestions.status, 200);
    const result = await suggestions.json() as { weather: string; dishes: unknown[] };
    assert.equal(result.weather, 'rain'); assert.equal(result.dishes.length, 0);
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections(); await closed;
  }
});
