import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import mcpRouter from '../routes/mcp.js';
import authRouter from '../routes/auth.js';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { addToCart, clearCart, getCartSummary } from '../services/cartService.js';
import { advanceOrderStatus, cancelOrder, getOrderById, placeOrderWithConfirmation, previewOrder } from '../services/orderService.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';

function makeUser(opts: {
  diet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens?: string[];
  city?: string;
  budget?: number;
} = {}) {
  return createEvalUser({
    diet: opts.diet ?? 'veg',
    allergens: opts.allergens ?? [],
    city: opts.city ?? 'Bengaluru',
    budget: opts.budget ?? 1000,
  }).user;
}

test('Master 1–3: Pizza, Biryani, and South Indian cuisine searches', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const rPizza = await executeNaturalLanguageCommand('Find pizza in Hyderabad.', 'demo', u.id, `m1-${u.id}`);
  assert.equal(rPizza.toolTraces[0].arguments.city, 'Hyderabad');
  assert.equal(rPizza.toolTraces[0].arguments.query, 'pizza');

  const rBiryani = await executeNaturalLanguageCommand('Show biryani in Bengaluru.', 'demo', u.id, `m2-${u.id}`);
  assert.equal(rBiryani.toolTraces[0].arguments.city, 'Bengaluru');
  assert.equal(rBiryani.toolTraces[0].arguments.cuisine, undefined);

  const rSouth = await executeNaturalLanguageCommand('Find South Indian restaurants in Chennai.', 'demo', u.id, `m3-${u.id}`);
  assert.equal(rSouth.toolTraces[0].arguments.city, 'Chennai');
  assert.equal(rSouth.toolTraces[0].arguments.cuisine, 'south indian');
});

test('Master 4–5: Exact dish ID retrieval and search without dish ID', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const rExact = await executeNaturalLanguageCommand('Add D2718 from R109', 'demo', u.id, `m4-${u.id}`);
  assert.equal(rExact.cart.items[0].itemId, 'D2718');
  assert.equal(rExact.cart.items[0].restaurantId, 'R109');

  const rNoId = await executeNaturalLanguageCommand('Show me five vegetarian dishes in Hyderabad. Do not add anything to my cart.', 'demo', u.id, `m5-${u.id}`);
  assert.equal(rNoId.toolTraces[0].tool, 'search_dishes');
  assert.equal(rNoId.toolTraces[0].arguments.city, 'Hyderabad');
  assert.equal(rNoId.toolTraces[0].arguments.limit, 5);
  assert.equal(rNoId.toolTraces.some((trace) => trace.tool === 'search_restaurants'), false);
  assert.match(rNoId.reply, /D\d{4}/);
});

test('Master 6–8: Add 1 item, add 2 items, and add multiple different dishes from same restaurant', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 2000 });
  const r1 = await executeNaturalLanguageCommand('Add 1 D2718 from R109', 'demo', u.id, `m6-${u.id}`);
  assert.equal(r1.cart.items[0].quantity, 1);

  const r2 = await executeNaturalLanguageCommand('Update quantity of D2718 to 2', 'demo', u.id, `m6-${u.id}`);
  assert.equal(r2.cart.items[0].quantity, 2);

  const secondVeg = MENU_ITEMS.find((d) => d.restaurantId === 'R109' && d.vegType === 'veg' && d.id !== 'D2718');
  assert.ok(secondVeg);
  const r3 = await executeNaturalLanguageCommand(`Add 1 ${secondVeg.id} from R109`, 'demo', u.id, `m6-${u.id}`);
  assert.equal(r3.cart.items.length, 2);
});

test('Master 9–11: Invalid dish ID, incorrect restaurant ID, and unsupported city', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const rBadDish = await executeNaturalLanguageCommand('Add D99999 to my cart', 'demo', u.id, `m9-${u.id}`);
  assert.equal(rBadDish.askedClarifyingQuestion, true);

  const rBadRest = await executeNaturalLanguageCommand('Show menu for R999', 'demo', u.id, `m10-${u.id}`);
  assert.equal(rBadRest.askedClarifyingQuestion, true);
  assert.match(rBadRest.reply, /not found/i);

  const rBadCity = await executeNaturalLanguageCommand('Find food in Jaipur', 'demo', u.id, `m11-${u.id}`);
  assert.equal(rBadCity.askedClarifyingQuestion, true);
  assert.match(rBadCity.reply, /supported cities/i);
});

test('Master 12–16: Veg, Jain, Allergen verification, Budget, and ETA validation', async () => {
  const vegUser = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const nonVeg = MENU_ITEMS.find((d) => d.vegType === 'nonveg');
  assert.ok(nonVeg);
  assert.throws(() => addToCart({ itemId: nonVeg.id, quantity: 1 }, vegUser.id), /vegetarian|veg/i);

  const jainUser = makeUser({ diet: 'jain', city: 'Bengaluru', budget: 500 });
  const nonJain = MENU_ITEMS.find((d) => !d.jainFriendly);
  assert.ok(nonJain);
  assert.throws(() => addToCart({ itemId: nonJain.id, quantity: 1 }, jainUser.id), /Jain|diet/i);

  const allergyUser = makeUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
  const rAllergy = await executeNaturalLanguageCommand('Find peanut-free vegetarian food in Bengaluru.', 'demo', allergyUser.id, `m14-${allergyUser.id}`);
  assert.match(rAllergy.reply, /cannot be verified|lacks ingredient|cross-contamination/i);

  const rBudget = await executeNaturalLanguageCommand('Show cheapest 5 vegetarian dishes under ₹200 in Hyderabad.', 'demo', vegUser.id, `m15-${vegUser.id}`);
  assert.equal(rBudget.toolTraces[0].arguments.max_price, 200);

  const rEta = await executeNaturalLanguageCommand('Find vegetarian food in Hyderabad within 30 minutes.', 'demo', vegUser.id, `m16-${vegUser.id}`);
  assert.equal(rEta.toolTraces[0].arguments.max_eta_min, 30);
});

test('Master 17–23: Closed restaurant, unavailable dish, view/update/remove/clear cart, search without cart mutation', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  const closedRest = RESTAURANTS.find((r) => !r.isOpen);
  if (closedRest) {
    const d = MENU_ITEMS.find((m) => m.restaurantId === closedRest.id);
    if (d) assert.throws(() => addToCart({ itemId: d.id, quantity: 1 }, u.id), /closed/i);
  }
  assert.throws(() => addToCart({ itemId: 'D99999', quantity: 1 }, u.id), /not found/i);

  addToCart({ itemId: 'D2718', quantity: 1 }, u.id);
  const vRes = await executeNaturalLanguageCommand('Show my current cart. Do not add, remove, update or clear anything.', 'demo', u.id, `m19-${u.id}`);
  assert.equal(vRes.toolTraces[0].tool, 'view_cart');
  assert.equal(vRes.cart.items[0].quantity, 1);

  const uRes = await executeNaturalLanguageCommand('Update quantity of D2718 to 3', 'demo', u.id, `m19-${u.id}`);
  assert.equal(uRes.cart.items[0].quantity, 3);

  const sRes = await executeNaturalLanguageCommand('Find vegetarian food in Hyderabad under ₹300', 'demo', u.id, `m19-${u.id}`);
  assert.equal(sRes.toolTraces[0].tool, 'search_dishes');
  assert.equal(getCartSummary(u.id).items[0].quantity, 3);

  const rmRes = await executeNaturalLanguageCommand('Remove D2718 from my cart', 'demo', u.id, `m19-${u.id}`);
  assert.equal(rmRes.cart.items.length, 0);

  addToCart({ itemId: 'D2718', quantity: 1 }, u.id);
  const clrRes = await executeNaturalLanguageCommand('Clear my cart', 'demo', u.id, `m19-${u.id}`);
  assert.equal(clrRes.cart.items.length, 0);
  clearCart(u.id);
});

test('Master 24–30: Preview, reject unconfirmed, confirm & place, track, cancel, prevent duplicate, preserve city', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 1000 });
  const sid = `m24-${u.id}`;
  await executeNaturalLanguageCommand('Find restaurants in Hyderabad.', 'demo', u.id, sid);
  await executeNaturalLanguageCommand('Add D2484 from R100', 'demo', u.id, sid);
  const prev = previewOrder(u.id, 1000, 'Hyderabad');
  assert.equal(prev.transaction_city, 'Hyderabad');
  assert.throws(() => placeOrderWithConfirmation({ userId: u.id, confirmationId: 'bad-id' }), /Invalid.*confirmation_id/i);

  const order = placeOrderWithConfirmation({
    userId: u.id,
    confirmationId: prev.confirmation_id,
    effectiveBudget: 1000,
    activeCity: 'Hyderabad',
    deliveryAddress: '12 Jubilee Hills, Hyderabad',
  });
  assert.equal(order.status, 'PLACED');
  assert.equal(getOrderById(order.orderId, u.id)?.orderId, order.orderId);

  await executeNaturalLanguageCommand('Add D2484 from R100', 'demo', u.id, sid);
  assert.throws(() => placeOrderWithConfirmation({ userId: u.id, confirmationId: prev.confirmation_id }), /Invalid.*confirmation_id/i);

  const cancelled = cancelOrder(order.orderId, u.id);
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(advanceOrderStatus(order.orderId, u.id).status, 'CANCELLED');
});

test('Master 31–34: Telugu Unicode, Telugu-English mixed, typos, follow-up & stale context', async () => {
  const u = makeUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
  const sid = `m31-${u.id}`;

  const telRes = await executeNaturalLanguageCommand('హైదరాబాద్‌లో 300 లోపు వెజ్ బిర్యానీ చూపించు', 'demo', u.id, sid);
  assert.equal(telRes.toolTraces[0].tool, 'search_dishes');
  assert.equal(telRes.toolTraces[0].arguments.city, 'Hyderabad');
  assert.equal(telRes.toolTraces[0].arguments.max_price, 300);
  assert.equal(telRes.toolTraces[0].arguments.cuisine, undefined);

  const tengRes = await executeNaturalLanguageCommand('banglore lo 200 lopu veg dosa chupinchu', 'demo', u.id, sid);
  assert.equal(tengRes.toolTraces[0].tool, 'search_dishes');
  assert.equal(tengRes.toolTraces[0].arguments.city, 'Bengaluru');
  assert.equal(tengRes.toolTraces[0].arguments.max_price, 200);
  assert.equal(tengRes.toolTraces[0].arguments.query, 'dosa');

  const typoRes = await executeNaturalLanguageCommand('Find vegeterian piza in hydrabad', 'demo', u.id, sid);
  assert.equal(typoRes.toolTraces[0].tool, 'search_dishes');
  assert.equal(typoRes.toolTraces[0].arguments.city, 'Hyderabad');
  assert.equal(typoRes.toolTraces[0].arguments.query, 'pizza');
  assert.ok(!typoRes.toolTraces[0].arguments.cuisine, 'Stale cuisine should not leak');
});

test('Master 35: MCP HTTP authentication & tool schema validation', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', authRouter);
  app.use('/mcp', mcpRouter);

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    const port = (server.address() as AddressInfo).port;
    const unauth = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(unauth.status, 401);

    const tokResp = await fetch(`http://127.0.0.1:${port}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 300 }),
    });
    const { token } = (await tokResp.json()) as { token: string };
    assert.ok(token);

    const listResp = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(listResp.status, 200);
    const listJson = (await listResp.json()) as {
      result: { tools: Array<{ name: string; inputSchema?: unknown; outputSchema?: unknown }> };
    };
    const names = listJson.result.tools.map((t) => t.name);
    for (const reqTool of ['search_restaurants', 'search_dishes', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']) {
      assert.ok(names.includes(reqTool), `Missing MCP tool ${reqTool}`);
    }
    for (const tool of listJson.result.tools) {
      assert.ok(tool.inputSchema, `MCP tool ${tool.name} must expose an input schema`);
      assert.ok(tool.outputSchema, `MCP tool ${tool.name} must expose an output schema`);
    }

    const client = new Client({ name: 'twiggy-genie-sdk-regression', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${port}/mcp`),
      { requestInit: { headers: { Authorization: `Bearer ${token}` } } }
    );
    try {
      await client.connect(transport);
      const sdkTools = await client.listTools();
      assert.deepEqual(
        sdkTools.tools.map((tool) => tool.name).sort(),
        [
          'add_to_cart',
          'cancel_order',
          'get_menu',
          'list_orders',
          'place_order',
          'preview_order',
          'search_dishes',
          'search_restaurants',
          'track_order',
          'view_cart',
        ]
      );
      const dishSearchResult = await client.callTool({
        name: 'search_dishes',
        arguments: {
          city: 'Pune',
          diet: 'veg',
          max_price: 300,
          price_comparison: 'lt',
          limit: 2,
        },
      });
      assert.equal(dishSearchResult.isError, undefined);
      const searchedDishes = dishSearchResult.structuredContent as {
        city?: string;
        dishes?: Array<{
          dish_id: string;
          name: string;
          restaurant_name: string;
          restaurant_id: string;
          city: string;
          price: number;
          spice_level: number;
          veg_type: string;
        }>;
      } | undefined;
      assert.equal(searchedDishes?.city, 'Pune');
      assert.equal(searchedDishes?.dishes?.length, 2);
      for (const dish of searchedDishes?.dishes || []) {
        assert.ok(dish.dish_id);
        assert.ok(dish.name);
        assert.ok(dish.restaurant_name);
        assert.ok(dish.restaurant_id);
        assert.equal(dish.city, 'Pune');
        assert.ok(dish.price < 300);
        assert.equal(dish.veg_type, 'veg');
        assert.ok(Number.isFinite(dish.spice_level));
      }
      const missingCityDishSearch = await client.callTool({
        name: 'search_dishes',
        arguments: { diet: 'veg', max_price: 300, limit: 2 },
      });
      assert.equal(missingCityDishSearch.isError, true);

      const filteredDishSearch = await client.callTool({
        name: 'search_dishes',
        arguments: {
          city: 'Hyderabad',
          diet: 'veg',
          max_price: 300,
          price_comparison: 'lt',
          limit: 5,
          query: 'Medu Vada',
          restaurant_id: 'R010',
          cuisine: 'South Indian',
          jain_only: true,
          min_spice: 2,
          max_spice: 2,
          open_only: true,
        },
      });
      assert.equal(filteredDishSearch.isError, undefined);
      const filteredDishes = filteredDishSearch.structuredContent as {
        dishes?: Array<{
          dish_id: string;
          restaurant_id: string;
          city: string;
          cuisine: string;
          price: number;
          spice_level: number;
          jain_friendly: boolean;
          is_open: boolean;
        }>;
      } | undefined;
      assert.deepEqual(filteredDishes?.dishes?.map((dish) => dish.dish_id), ['D0226']);
      assert.deepEqual(filteredDishes?.dishes?.[0], {
        dish_id: 'D0226',
        name: 'Medu Vada',
        restaurant_name: 'Tiffin Hub 10',
        restaurant_id: 'R010',
        city: 'Hyderabad',
        cuisine: 'South Indian',
        price: 272,
        spice_level: 2,
        veg_type: 'veg',
        jain_friendly: true,
        allergens: [],
        prep_minutes: 12,
        rating: 3.5,
        eta_min: 39,
        is_open: true,
      });

      const ratingSearchResult = await client.callTool({
        name: 'search_restaurants',
        arguments: { city: 'Hyderabad', min_rating: 4, min_rating_exclusive: true },
      });
      assert.equal(ratingSearchResult.isError, undefined);
      const ratingSearch = ratingSearchResult.structuredContent as {
        restaurants?: Array<{
          rating: number;
          matching_dishes: number;
        }>;
      } | undefined;
      assert.ok((ratingSearch?.restaurants?.length || 0) > 0);
      assert.ok(ratingSearch?.restaurants?.every((restaurant) => restaurant.rating > 4));
      assert.ok(ratingSearch?.restaurants?.every((restaurant) => restaurant.matching_dishes > 0));
      const menuResult = await client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: 'R010', city: 'Hyderabad' },
      });
      assert.equal(menuResult.isError, undefined);
      const structuredMenu = menuResult.structuredContent as {
        city?: string;
        dishes?: Array<{ dish_id: string; price: number; vegetarian: boolean }>;
      } | undefined;
      assert.equal(structuredMenu?.city, 'Hyderabad');
      const menuDishes = structuredMenu?.dishes || [];
      assert.ok(menuDishes.some((dish) => dish.dish_id === 'D0250'));
      assert.equal(menuDishes.length, MENU_ITEMS.filter(d => d.restaurantId === 'R010' && d.vegType === 'veg').length,
        'Saved vegetarian profile filters the menu');
      assert.ok(menuDishes.every(dish => dish.vegetarian));
      const filteredMenu = await client.callTool({
        name: 'get_menu', arguments: { restaurant_id: 'R010', city: 'Hyderabad', diet: 'veg', max_price: 300 }
      });
      assert.ok(!filteredMenu.isError);
      const explicitlyFilteredMenuDishes = (filteredMenu.structuredContent as { dishes: typeof menuDishes }).dishes;
      assert.ok(explicitlyFilteredMenuDishes.length > 0);
      assert.ok(explicitlyFilteredMenuDishes.every((dish) => dish.price <= 300 && dish.vegetarian));
      const wrongCityMenu = await client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: 'R010', city: 'Bengaluru' },
      });
      assert.equal(wrongCityMenu.isError, true);

      const wrongRestaurantAdd = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: 'D0250', restaurant_id: 'R011', quantity: 1 },
      });
      assert.equal(wrongRestaurantAdd.isError, true);
      const addResult = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: 'D0250', restaurant_id: 'R010', quantity: 1 },
      });
      assert.equal(addResult.isError, undefined);
      const cartResult = await client.callTool({ name: 'view_cart', arguments: {} });
      const structuredCart = cartResult.structuredContent as {
        items?: Array<{ itemId: string; restaurantId: string; quantity: number }>;
      } | undefined;
      assert.equal(structuredCart?.items?.length, 1);
      assert.equal(structuredCart?.items?.[0].itemId, 'D0250');
      assert.equal(structuredCart?.items?.[0].restaurantId, 'R010');
      assert.equal(structuredCart?.items?.[0].quantity, 1);

      const secondTokenResponse = await fetch(`http://127.0.0.1:${port}/api/eval/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 300 }),
      });
      const { token: secondToken } = (await secondTokenResponse.json()) as { token: string };
      const secondClient = new Client({ name: 'twiggy-genie-isolation-regression', version: '1.0.0' });
      const secondTransport = new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${port}/mcp`),
        { requestInit: { headers: { Authorization: `Bearer ${secondToken}` } } }
      );
      try {
        await secondClient.connect(secondTransport);
        const secondCartResult = await secondClient.callTool({ name: 'view_cart', arguments: {} });
        const secondCart = secondCartResult.structuredContent as {
          items?: Array<{ itemId: string }>;
        } | undefined;
        assert.deepEqual(secondCart?.items, [], 'A second authenticated user must not see the first user cart');
      } finally {
        await secondClient.close();
      }

      const removeResult = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: 'D0250', quantity: 0, allow_zero_remove: true },
      });
      assert.equal(removeResult.isError, undefined);
      const emptiedCartResult = await client.callTool({ name: 'view_cart', arguments: {} });
      const emptiedCart = emptiedCartResult.structuredContent as {
        items?: Array<{ itemId: string }>;
      } | undefined;
      assert.deepEqual(emptiedCart?.items, []);
    } finally {
      await client.close();
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
