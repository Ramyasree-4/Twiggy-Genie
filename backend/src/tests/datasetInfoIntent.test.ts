import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCities, getCuisines } from '../services/restaurantService.js';

test('Dataset Info 1: Exact prompt "List all 6 cities supported by your food delivery dataset..." returns ONLY the 6 dataset cities with 0 tool calls', async () => {
  const datasetCities = getCities();
  assert.equal(datasetCities.length, 6);

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const res = await executeNaturalLanguageCommand(
    'List all 6 cities supported by your food delivery dataset. Show only the city names. Do not search restaurants or modify my cart.',
    'demo',
    user.id,
    `di-1-${user.id}`
  );

  assert.equal(res.toolTraces.length, 0, 'Must NOT call search_restaurants or any commerce MCP tool');
  assert.equal(res.cart.items.length, 0);
  const lines = res.reply.split('\n').map((l) => l.trim()).filter(Boolean);
  assert.deepEqual(lines, datasetCities, 'Reply must contain ONLY the exact 6 dataset city names');
});

test('Dataset Info 2: Exact prompt "What are the names of all cities available in your dataset?..." returns ONLY the 6 dataset cities with 0 tool calls', async () => {
  const datasetCities = getCities();
  assert.equal(datasetCities.length, 6);

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const res = await executeNaturalLanguageCommand(
    'What are the names of all cities available in your dataset? Answer with city names only. Do not call any restaurant or menu tools.',
    'demo',
    user.id,
    `di-2-${user.id}`
  );

  assert.equal(res.toolTraces.length, 0, 'Must NOT call any restaurant or menu tools');
  const lines = res.reply.split('\n').map((l) => l.trim()).filter(Boolean);
  assert.deepEqual(lines, datasetCities, 'Reply must contain ONLY the exact 6 dataset city names');
});

test('Dataset Info 3: Restaurant counts / dataset summary and cuisines answered directly with 0 tool calls', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const summaryRes = await executeNaturalLanguageCommand(
    'How many restaurants and dishes are in your dataset? Do not search restaurants.',
    'demo',
    user.id,
    `di-3a-${user.id}`
  );
  assert.equal(summaryRes.toolTraces.length, 0);
  assert.ok(summaryRes.reply.includes('120'));
  assert.ok(summaryRes.reply.includes('3000'));
  for (const c of getCities()) {
    assert.ok(summaryRes.reply.includes(c));
  }

  const cuisineRes = await executeNaturalLanguageCommand(
    'What cuisines are available in your dataset? Do not call any tools.',
    'demo',
    user.id,
    `di-3b-${user.id}`
  );
  assert.equal(cuisineRes.toolTraces.length, 0);
  for (const cuisine of getCuisines()) {
    assert.ok(cuisineRes.reply.includes(cuisine));
  }
});

test('Saved city filters assistant searches despite stale UI context, with explicit city overrides', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });

  const selectedCitySearch = await executeNaturalLanguageCommand(
    'Find open restaurants.',
    'demo',
    user.id,
    `city-context-${user.id}`,
    'Mumbai'
  );
  assert.deepEqual(selectedCitySearch.toolTraces.map((trace) => trace.tool), ['search_restaurants']);
  assert.equal(selectedCitySearch.toolTraces[0].arguments.city, user.city);

  const allCitiesSearch = await executeNaturalLanguageCommand(
    'Find open restaurants across all cities.',
    'demo',
    user.id,
    `all-cities-${user.id}`,
    'All'
  );
  assert.deepEqual(allCitiesSearch.toolTraces.map((trace) => trace.tool), getCities().map(() => 'search_restaurants'));
  assert.deepEqual(allCitiesSearch.toolTraces.map(trace => trace.arguments.city).sort(), getCities().sort());
  for (const city of getCities()) {
    assert.ok(allCitiesSearch.reply.includes(city), `Expected cross-city results to include ${city}`);
  }

  const explicitCitySearch = await executeNaturalLanguageCommand(
    'Find open restaurants in Pune.',
    'demo',
    user.id,
    `explicit-city-${user.id}`,
    'Mumbai'
  );
  assert.deepEqual(explicitCitySearch.toolTraces.map((trace) => trace.tool), ['search_restaurants']);
  assert.equal(explicitCitySearch.toolTraces[0].arguments.city, 'Pune');
});
