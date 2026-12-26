import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import assistantRoutes from '../routes/assistant.js';
import { MENU_ITEMS } from '../data/dataset.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';
import { getCartSummary } from '../services/cartService.js';
import { getCities, getCuisines, getMenuItemById } from '../services/restaurantService.js';

test('Dish discovery across every city uses dish-level MCP searches and returns exact matching records', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Pune',
    budget: 2000,
  });
  const cartBefore = getCartSummary(user.id);
  const res = await executeNaturalLanguageCommand(
    'Find exactly 2 vegetarian dishes priced below ₹300 in each of the six cities.',
    'demo',
    user.id,
    `dish-search-six-cities-${user.id}`,
    'Pune'
  );

  const expectedCities = getCities().slice().sort();
  assert.equal(res.toolTraces.length, expectedCities.length);
  assert.deepEqual(
    res.toolTraces.map((trace) => trace.tool),
    expectedCities.map(() => 'search_dishes')
  );

  for (const [index, city] of expectedCities.entries()) {
    const trace = res.toolTraces[index];
    assert.equal(trace.arguments.city, city);
    assert.equal(trace.arguments.diet, 'veg');
    assert.equal(trace.arguments.max_price, 300);
    assert.equal(trace.arguments.price_comparison, 'lt');
    assert.equal(trace.arguments.limit, 2);

    const result = trace.result as {
      city: string;
      total_matches: number;
      dishes: Array<{
        dish_id: string;
        name: string;
        restaurant_name: string;
        restaurant_id: string;
        city: string;
        price: number;
        spice_level: number;
        veg_type: string;
      }>;
    };
    assert.equal(result.city, city);
    assert.ok(result.total_matches >= 2, `Expected at least two matches in ${city}`);
    assert.equal(result.dishes.length, 2, `Expected exactly two dish records for ${city}`);
    for (const dish of result.dishes) {
      const source = getMenuItemById(dish.dish_id);
      assert.ok(source, `Expected ${dish.dish_id} in the source dataset`);
      assert.equal(source.item.name, dish.name);
      assert.equal(source.item.restaurantId, dish.restaurant_id);
      assert.equal(source.restaurant.name, dish.restaurant_name);
      assert.equal(source.restaurant.city, city);
      assert.equal(dish.city, city);
      assert.equal(source.item.price, dish.price);
      assert.ok(dish.price < 300);
      assert.equal(source.item.spiceLevel, dish.spice_level);
      assert.equal(source.item.vegType, 'veg');
      assert.equal(dish.veg_type, 'veg');
    }
    assert.ok(res.reply.includes(city));
  }

  assert.equal(res.reply.match(/^• /gm)?.length, 12);
  assert.deepEqual(res.cart, cartBefore);
  assert.equal(
    res.toolTraces.some((trace) =>
      ['search_restaurants', 'add_to_cart', 'view_cart', 'preview_order', 'place_order'].includes(trace.tool)
    ),
    false
  );
});

test('Authenticated Assistant searches chicken biryani across all six cities using exact dish records', async () => {
  const { user, token } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Pune',
    budget: 2000,
  });
  const cartBefore = getCartSummary(user.id);
  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistantRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const port = (server.address() as AddressInfo).port;

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/assistant/command`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        command: 'Find chicken biryani only across Hyderabad, Bengaluru, Chennai, Delhi, Mumbai and Pune.',
        provider: 'demo',
        sessionId: `live-six-city-${user.id}`,
        selectedCity: 'Pune',
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json() as {
      toolTraces: Array<{
        tool: string;
        arguments: Record<string, unknown>;
        result: {
          city: string;
          total_matches: number;
          dishes: Array<{
            dish_id: string;
            name: string;
            restaurant_name: string;
            restaurant_id: string;
            city: string;
            price: number;
            spice_level: number;
            veg_type: string;
          }>;
        };
      }>;
      reply: string;
      cart: { items: unknown[] };
    };

    const cities = getCities().slice().sort();
    assert.equal(result.toolTraces.length, cities.length);
    for (const [index, city] of cities.entries()) {
      const trace = result.toolTraces[index];
      assert.equal(trace.tool, 'search_dishes');
      assert.equal(trace.arguments.city, city);
      assert.equal(trace.arguments.diet, 'nonveg');
      assert.equal(trace.arguments.max_price, undefined);
      assert.equal(trace.arguments.query, 'chicken biryani');
      assert.equal(trace.arguments.limit, 2);
      assert.equal(trace.result.city, city);
      const sourceMatches = MENU_ITEMS.filter((dish) => {
        const name = dish.name.toLowerCase();
        return name.includes('chicken') && name.includes('biryani') &&
          getMenuItemById(dish.id)?.restaurant.city === city;
      });
      assert.equal(trace.result.total_matches, sourceMatches.length);
      assert.equal(trace.result.dishes.length, Math.min(2, sourceMatches.length));
      if (sourceMatches.length === 0) {
        assert.ok(result.reply.includes(`### ${city} — 0 found`));
      }
      for (const dish of trace.result.dishes) {
        const source = getMenuItemById(dish.dish_id);
        assert.ok(source);
        const lowerName = dish.name.toLowerCase();
        assert.ok(lowerName.includes('chicken') && lowerName.includes('biryani'));
        assert.doesNotMatch(lowerName, /\b(?:egg|veg|paneer|mutton)\b/);
        assert.equal(dish.veg_type, 'nonveg');
        assert.equal(dish.restaurant_id, source.restaurant.id);
        assert.equal(dish.city, city);
        assert.equal(source.restaurant.city, city);
        assert.equal(dish.price, source.item.price);
        assert.equal(dish.spice_level, source.item.spiceLevel);
        assert.ok(result.reply.includes(dish.dish_id));
        assert.ok(result.reply.includes(dish.name));
        assert.ok(result.reply.includes(dish.restaurant_name));
        assert.ok(result.reply.includes(`₹${dish.price}`));
      }
    }
    assert.equal(
      result.toolTraces.some((trace) =>
        ['search_restaurants', 'add_to_cart', 'view_cart', 'preview_order', 'place_order'].includes(trace.tool)
      ),
      false
    );
    assert.deepEqual(result.cart.items, cartBefore.items);
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});

test('Authenticated Assistant preserves biryani modifiers, saved diet, and egg-allergy limits', async () => {
  const cases = [
    {
      command: 'Find exactly 2 chicken biryani dishes in Hyderabad.',
      city: 'Hyderabad',
      diet: 'veg' as const,
      allergens: [] as string[],
      expectedQuery: 'chicken biryani',
      expectedDiet: 'veg',
    },
    {
      command: 'Find exactly 2 mutton biryani dishes in Pune.',
      city: 'Pune',
      diet: 'nonveg' as const,
      allergens: [] as string[],
      expectedQuery: 'mutton biryani',
    },
    {
      command: 'Find exactly 2 vegetarian biryani dishes in Chennai.',
      city: 'Chennai',
      diet: 'nonveg' as const,
      allergens: [] as string[],
      expectedQuery: 'biryani',
      expectedDiet: 'veg',
    },
    {
      command: 'Find exactly 2 chicken biryani dishes in Hyderabad.',
      city: 'Hyderabad',
      diet: 'nonveg' as const,
      allergens: [] as string[],
      expectedQuery: 'chicken biryani',
    },
    {
      command: 'Find exactly 2 chicken biryani dishes in Hyderabad.',
      city: 'Hyderabad',
      diet: 'nonveg' as const,
      allergens: ['egg'],
      expectedQuery: 'chicken biryani',
    },
    {
      command: 'Find exactly 2 chicken biryani dishes in South Indian cuisine in Hyderabad.',
      city: 'Hyderabad',
      diet: 'nonveg' as const,
      allergens: [] as string[],
      expectedQuery: 'chicken biryani',
      expectedCuisine: 'south indian',
    },
  ];
  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistantRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const port = (server.address() as AddressInfo).port;

  try {
    for (const [index, scenario] of cases.entries()) {
      const { user, token } = createEvalUser({
        diet: scenario.diet,
        allergens: scenario.allergens,
        city: scenario.city,
        budget: 2000,
      });
      const cartBefore = getCartSummary(user.id);
      const response = await fetch(`http://127.0.0.1:${port}/api/assistant/command`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          command: scenario.command,
          provider: 'openai',
          sessionId: `qualified-biryani-${index}-${user.id}`,
        }),
      });
      assert.equal(response.status, 200);
      const result = await response.json() as {
        toolTraces: Array<{
          tool: string;
          arguments: Record<string, unknown>;
          result: {
            city: string;
            total_matches: number;
            verification_notice?: string;
            dishes: Array<{
              dish_id: string;
              name: string;
              restaurant_name: string;
              restaurant_id: string;
              city: string;
              price: number;
              spice_level: number;
              veg_type: string;
            }>;
          };
        }>;
        reply: string;
        cart: { items: unknown[] };
        providerUsed: string;
      };

      assert.equal(result.toolTraces.length, 1, scenario.command);
      assert.equal(result.providerUsed, 'demo');
      const [trace] = result.toolTraces;
      assert.equal(trace.tool, 'search_dishes', scenario.command);
      assert.equal(trace.arguments.city, scenario.city);
      assert.equal(trace.arguments.query, scenario.expectedQuery);
      assert.equal(trace.arguments.limit, 2);
      assert.equal(trace.arguments.diet, scenario.expectedDiet ?? scenario.diet);
      assert.equal(trace.arguments.cuisine, scenario.expectedCuisine);
      assert.deepEqual(
        trace.arguments.exclude_allergens,
        scenario.allergens.length > 0 ? scenario.allergens : undefined
      );
      assert.equal(trace.arguments.max_price, undefined);
      assert.equal(trace.result.city, scenario.city);

      for (const dish of trace.result.dishes) {
        const source = getMenuItemById(dish.dish_id);
        assert.ok(source);
        assert.equal(dish.name, source.item.name);
        assert.equal(dish.restaurant_id, source.restaurant.id);
        assert.equal(dish.restaurant_name, source.restaurant.name);
        assert.equal(dish.city, scenario.city);
        assert.equal(source.restaurant.city, scenario.city);
        assert.equal(dish.price, source.item.price);
        assert.equal(dish.spice_level, source.item.spiceLevel);
        assert.ok(result.reply.includes(dish.dish_id));
        assert.ok(result.reply.includes(dish.name));
        assert.ok(result.reply.includes(dish.restaurant_name));
        assert.ok(result.reply.includes(`₹${dish.price}`));
        if (scenario.expectedQuery.includes('chicken')) {
          assert.match(dish.name.toLowerCase(), /chicken.*biryani|biryani.*chicken/);
          assert.equal(dish.veg_type, 'nonveg');
        } else if (scenario.expectedQuery.includes('mutton')) {
          assert.match(dish.name.toLowerCase(), /mutton.*biryani|biryani.*mutton/);
        }
        if (scenario.expectedDiet === 'veg') assert.equal(dish.veg_type, 'veg');
      }

      if (scenario.allergens.includes('egg')) {
        assert.equal(trace.arguments.exclude_allergens instanceof Array, true);
        assert.equal(trace.result.dishes.length, 0);
        assert.match(trace.result.verification_notice || '', /safety cannot be confirmed/i);
        assert.match(result.reply, /ingredient and cross-contamination data/i);
      }
      assert.equal(
        result.toolTraces.some((item) =>
          ['search_restaurants', 'add_to_cart', 'view_cart', 'preview_order', 'place_order'].includes(item.tool)
        ),
        false
      );
      assert.deepEqual(result.cart.items, cartBefore.items);
    }
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});

test('Challenge 1: Dynamic 6-city search_restaurants receives exact city, switches cleanly, never silently falls back', async () => {
  const cities = getCities();
  assert.equal(cities.length, 6);

  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const sid = `six-city-seq-${user.id}`;

  for (const city of cities) {
    const res = await executeNaturalLanguageCommand(
      `Find open restaurants in ${city}`,
      'demo',
      user.id,
      sid
    );
    const trace = res.toolTraces.find((t) => t.tool === 'search_restaurants');
    assert.ok(trace, `Expected search_restaurants trace for ${city}`);
    assert.equal(trace.arguments.city, city, `Expected city="${city}" in MCP trace`);
    assert.equal(res.cart.items.length, 0, 'Search must not modify cart');
  }

  // Unsupported city must ask for clarification rather than defaulting to Bengaluru
  const bad = await executeNaturalLanguageCommand(
    'Find restaurants in Atlantis',
    'demo',
    user.id,
    sid
  );
  assert.equal(bad.askedClarifyingQuestion, true);
  assert.equal(bad.toolTraces.length, 0);
});

test('Challenge 2: Food searches use search_dishes and preserve natural-language budget phrases', async () => {
  const cases: Array<{ text: string; expectedMax: number }> = [
    { text: 'Find food in Hyderabad under ₹150', expectedMax: 150 },
    { text: 'Find food in Hyderabad within ₹150', expectedMax: 150 },
    { text: 'Find food in Chennai below ₹300', expectedMax: 300 },
    { text: 'Find food in Pune budget ₹300', expectedMax: 300 },
    { text: 'Find food in Mumbai up to ₹500', expectedMax: 500 },
    { text: 'Find food in Delhi under ₹2,000', expectedMax: 2000 },
  ];

  for (const c of cases) {
    const { user } = createEvalUser({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const res = await executeNaturalLanguageCommand(
      c.text,
      'demo',
      user.id,
      `budget-${Date.now()}-${Math.random()}`
    );
    const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
    assert.ok(trace, `Expected search_dishes for "${c.text}"`);
    assert.equal(trace.arguments.max_price, c.expectedMax, `Mismatch for "${c.text}"`);
    assert.equal(
      res.toolTraces.some((item) => item.tool === 'search_restaurants'),
      false,
      'Food discovery must not be routed through restaurant search'
    );
    assert.equal(res.cart.items.length, 0);
  }
});

test('Challenge 3: "Find vegetarian Biryani in Hyderabad under ₹300" uses dish search with exact filters', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find vegetarian Biryani in Hyderabad under ₹300.',
    'demo',
    user.id,
    `biryani-hyd-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.city, 'Hyderabad');
  assert.equal(trace.arguments.cuisine, undefined);
  assert.equal(trace.arguments.diet, 'veg');
  assert.equal(trace.arguments.max_price, 300);
  assert.equal(trace.arguments.price_comparison, 'lt');
  assert.equal(res.toolTraces.some((item) => item.tool === 'search_restaurants'), false);
  assert.equal(res.cart.items.length, 0);
});

test('Challenge 4: "Find Chinese food in Chennai below ₹150" searches dishes and preserves all filters', async () => {
  const { user } = createEvalUser({
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 2000,
  });
  const res = await executeNaturalLanguageCommand(
    'Find Chinese food in Chennai below ₹150.',
    'demo',
    user.id,
    `chinese-chn-${user.id}`
  );
  const trace = res.toolTraces.find((t) => t.tool === 'search_dishes');
  assert.ok(trace);
  assert.equal(trace.arguments.city, 'Chennai');
  assert.equal(trace.arguments.cuisine, 'chinese');
  assert.equal(trace.arguments.max_price, 150);
  assert.equal(trace.arguments.diet, 'nonveg');
  assert.equal(res.toolTraces.some((item) => item.tool === 'search_restaurants'), false);
  assert.equal(res.cart.items.length, 0);
  assert.ok(getCuisines().includes('Chinese'));
});
