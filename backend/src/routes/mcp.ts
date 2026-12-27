import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticatedSessionKey, verifyBearerToken } from '../services/authService.js';
import { traceMenu } from '../services/menuTrace.js';
import { getCartSummary, setDishQuantity } from '../services/cartService.js';
import { MENU_ITEMS } from '../data/dataset.js';
import { evaluateDishAllergySafety, getSavedDiet, normalizeAllergen, stricterDiet } from '../services/guardrailService.js';
import {
  cancelOrder,
  getOrderById,
  getOrderHistory,
  placeOrderWithConfirmation,
  previewOrder,
  resolveAuthenticatedCheckoutKey,
} from '../services/orderService.js';
import {
  getCities,
  getCompleteMenu,
  inspectBlockedMenu,
  discoverRestaurantRecords,
  searchDishesByCity,
} from '../services/restaurantService.js';
import { store } from '../store/state.js';

const appliedFiltersSchema = z.record(z.string(), z.unknown());
const restaurantResultSchema = z.object({
  restaurant_id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  is_open: z.boolean(),
  eta_min: z.number(),
  matching_dishes: z.number(),
  matching_dishes_preview: z.array(
    z.object({ dish_id: z.string(), name: z.string(), price: z.number() })
  ).optional(),
});
const dishResultSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  restaurant_name: z.string(),
  restaurant_id: z.string(),
  city: z.string(),
  cuisine: z.string(),
  price: z.number(),
  spice_level: z.number(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  allergens: z.array(z.string()).nullable(),
  prep_minutes: z.number(),
  rating: z.number(),
  eta_min: z.number(),
  is_open: z.boolean(),
});
const cartItemSchema = z.object({
  cartItemId: z.string(),
  itemId: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  name: z.string(),
  image: z.string(),
  unitPrice: z.number(),
  quantity: z.number(),
  dietary: z.enum(['veg', 'non-veg', 'egg']),
  customizations: z.object({
    size: z.string().optional(),
    spiceLevel: z.string().optional(),
    addOns: z.array(z.string()).optional(),
    notes: z.string().optional(),
  }),
  lineTotal: z.number(),
});
const cartSummarySchema = z.object({
  items: z.array(cartItemSchema),
  restaurantId: z.string().nullable(),
  restaurantName: z.string().nullable(),
  restaurantCity: z.string().nullable(),
  itemCount: z.number(),
  subtotal: z.number(),
  tax: z.number(),
  deliveryFee: z.number(),
  total: z.number(),
});

export function createMcpServerForUser(userId: string, sessionKey: string = userId): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  function jsonOk(payload: unknown) {
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
      structuredContent:
        typeof payload === 'object' && payload !== null && !Array.isArray(payload)
          ? (payload as Record<string, unknown>)
          : { result: payload },
    };
  }

  // 1. search_restaurants (uses centralized universal filtering engine)
  server.registerTool(
    'search_restaurants',
    {
      description:
        'Find restaurant records by city and requested filters. Restaurant availability does not certify dish allergy safety.',
      outputSchema: z.object({
        applied_filters: appliedFiltersSchema,
        restaurants: z.array(restaurantResultSchema),
      }),
      inputSchema: {
      city: z.string().optional(),
      include_closed: z.boolean().optional(),
      open_only: z.boolean().optional(),
      price_comparison: z.enum(['lt', 'lte']).optional(),
      cuisine: z.string().optional().default(''),
      max_price: z.number().optional(),
      max_eta_min: z.number().int().optional(),
      min_rating: z.number().optional().default(0),
      min_rating_exclusive: z.boolean().optional().default(false),
      limit: z.number().int().min(1).max(50).optional(),
      min_spice: z.number().int().min(0).max(5).optional(),
      max_spice: z.number().int().min(0).max(5).optional(),
      jain_only: z.boolean().optional(),
      diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
      exclude_allergens: z.array(z.string()).optional(),
      query: z.string().optional(),
    },
    },
    async (args) => {
      const user = store.getUser(userId);
      const supportedCities = getCities();
      const requestedCity = args.city?.trim();
      const activeCity = requestedCity
        ? supportedCities.find((c) => c.toLowerCase() === requestedCity.toLowerCase())
        : user.city;

      if (requestedCity && !activeCity) {
        throw new Error(
          `Unsupported city '${requestedCity}'. Supported cities are: ${supportedCities.join(', ')}.`
        );
      }

      const effectiveMaxPrice = Math.min(
        user.budget,
        args.max_price !== undefined && args.max_price > 0 ? args.max_price : Infinity
      );
      const effectiveDiet = args.diet ?? getSavedDiet(user);
      const effectiveAllergens = Array.from(
        new Set([...user.allergens, ...(args.exclude_allergens || [])].map(normalizeAllergen))
      );
      const out = discoverRestaurantRecords({
        user: { ...user, city: activeCity!, diet: effectiveDiet,
          dietaryPreference: effectiveDiet === 'veg' || effectiveDiet === 'jain' ? 'veg' : effectiveDiet === 'eggetarian' ? 'egg' : 'all',
          allergens: effectiveAllergens },
        includeClosed: !args.open_only && args.include_closed,
        priceExclusive: args.price_comparison === 'lt',
        criteria: {
          city: activeCity,
          cuisine: args.cuisine || undefined,
          maxPrice: args.max_price !== undefined ? effectiveMaxPrice : undefined,
          maxEtaMin: args.max_eta_min,
          minRestaurantRating: args.min_rating,
          minRestaurantRatingExclusive: args.min_rating_exclusive,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          jainOnly: args.jain_only,
          diet: effectiveDiet,
          requestedDiet: args.diet,
          excludeAllergens: effectiveAllergens,
          query: args.query,
        },
      });
      return jsonOk({
        applied_filters: {
          city: activeCity,
          diet: args.diet ?? effectiveDiet,
          max_price: effectiveMaxPrice,
          max_eta_min: args.max_eta_min ?? null,
          min_rating: args.min_rating,
          min_rating_exclusive: args.min_rating_exclusive,
          exclude_allergens: effectiveAllergens,
          ...(args.open_only !== undefined ? { open_only: args.open_only } : {}),
        },
        restaurants: args.limit === undefined ? out : out.slice(0, args.limit),
      });
    }
  );

  // 2. search_dishes (requires a city; returns actual dish records, not restaurants)
  server.registerTool(
    'search_dishes',
    {
      description:
        'Search actual dataset dishes in one explicitly named city by name, cuisine, restaurant, diet, Jain status, price, spice, allergens, ETA, and open status. Use for dish searches, not search_restaurants.',
      outputSchema: z.object({
        city: z.string(),
        applied_filters: appliedFiltersSchema,
        total_matches: z.number(),
        verification_notice: z.string().optional(),
        dishes: z.array(dishResultSchema),
      }),
      inputSchema: {
      city: z.string().trim().min(1),
      diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
      max_price: z.number().positive().optional(),
      price_comparison: z.enum(['lt', 'lte']).optional().default('lte'),
      limit: z.number().int().min(1).max(50).optional().default(10),
      offset: z.number().int().min(0).optional().default(0),
      query: z.string().optional(),
      restaurant_id: z.string().optional(),
      cuisine: z.string().optional(),
      jain_only: z.boolean().optional(),
      min_spice: z.number().int().min(0).max(5).optional(),
      max_spice: z.number().int().min(0).max(5).optional(),
      min_rating: z.number().min(0).max(5).optional(),
      max_eta_min: z.number().int().min(1).optional(),
      open_only: z.boolean().optional(),
      sort_by: z.enum(['cheapest', 'best_rated']).optional(),
      exclude_allergens: z.array(z.string()).optional(),
    },
    },
    async (args) => {
      const user = store.getUser(userId);
      const city = getCities().find(
        (supportedCity) => supportedCity.toLowerCase() === args.city.toLowerCase()
      );
      if (!city) {
        throw new Error(
          `Unsupported city '${args.city}'. Supported cities are: ${getCities().join(', ')}.`
        );
      }

      const diet = args.diet ?? getSavedDiet(user);
      const allergens = Array.from(
        new Set([...user.allergens, ...(args.exclude_allergens || [])].map(normalizeAllergen))
      );
      const maxPrice =
        args.max_price === undefined ? undefined : Math.min(user.budget, args.max_price);
      const result = searchDishesByCity({
        city,
        user: { ...user, city, diet,
          dietaryPreference: diet === 'veg' || diet === 'jain' ? 'veg' : diet === 'eggetarian' ? 'egg' : 'all', allergens },
        diet,
        requestedDiet: args.diet,
        maxPrice,
        priceComparison: args.price_comparison,
        limit: args.limit,
        offset: args.offset,
        query: args.query,
        restaurantId: args.restaurant_id,
        cuisine: args.cuisine,
        jainOnly: args.jain_only,
        minSpice: args.min_spice,
        maxSpice: args.max_spice,
        minRating: args.min_rating,
        maxEtaMin: args.max_eta_min,
        openOnly: args.open_only,
        sortBy: args.sort_by,
        excludeAllergens: allergens,
      });

      return jsonOk({
        city: result.city,
        applied_filters: {
          city,
          diet: args.diet ?? diet,
          max_price: maxPrice ?? null,
          profile_budget: user.budget,
          price_comparison: args.price_comparison,
          limit: args.limit,
          ...(args.query ? { query: args.query } : {}),
          ...(args.restaurant_id ? { restaurant_id: args.restaurant_id } : {}),
          ...(args.cuisine ? { cuisine: args.cuisine } : {}),
          ...(args.jain_only !== undefined ? { jain_only: args.jain_only } : {}),
          ...(args.min_spice !== undefined ? { min_spice: args.min_spice } : {}),
          ...(args.max_spice !== undefined ? { max_spice: args.max_spice } : {}),
          ...(args.min_rating !== undefined ? { min_rating: args.min_rating } : {}),
          ...(args.max_eta_min !== undefined ? { max_eta_min: args.max_eta_min } : {}),
          ...(args.open_only !== undefined ? { open_only: args.open_only } : {}),
          ...(args.sort_by ? { sort_by: args.sort_by } : {}),
          exclude_allergens: allergens,
        },
        total_matches: result.total_matches,
        ...(result.verification_notice
          ? { verification_notice: result.verification_notice }
          : {}),
        dishes: result.dishes,
      });
    }
  );

  // 3. get_menu applies saved dietary restrictions and explicit menu filters.
  server.registerTool(
    'get_menu',
    {
      description:
        'Get a restaurant menu. For a complete menu, omit diet and all optional filters. Do not infer diet from cuisine, prior searches, or a nonveg profile. Only supply diet when the user explicitly requests a dish diet. Saved restrictive profiles are enforced by the server.',
      outputSchema: z.object({
        restaurant_id: z.string(),
        name: z.string(),
        city: z.string(),
        is_open: z.boolean(),
        applied_filters: appliedFiltersSchema,
        total_dishes: z.number(),
        eligible_count: z.number(),
        filtered_out_count: z.number(),
        verification_notice: z.string().optional(),
        dishes: z.array(
          z.object({
            dish_id: z.string(),
            name: z.string(),
            description: z.string(),
            price: z.number(),
            vegetarian: z.boolean(),
            veg_type: z.enum(['veg', 'egg', 'nonveg']),
            jain: z.boolean(),
            spice: z.number(),
            allergens: z.array(z.string()).nullable(),
            ingredients: z.string(),
            peanut_cross_contamination: z.string(),
            safety_status: z.enum(['verified_safe', 'contains_allergen', 'unknown', 'not_applicable']),
            safety_reason: z.string(),
            prep_min: z.number(),
            eta_min: z.number(),
            rating: z.number(),
          })
        ),
        blocked_dishes: z.array(
          z.object({
            dish_id: z.string(),
            name: z.string(),
            price: z.number(),
            safety_status: z.enum(['verified_safe', 'contains_allergen', 'unknown', 'not_applicable']),
            blocked_reason: z.string(),
            allergens: z.array(z.string()).nullable().optional(),
            ingredients: z.string().optional(),
            peanut_cross_contamination: z.string().optional(),
            safety_reason: z.string().optional(),
          })
        ).optional(),
      }),
      inputSchema: {
      restaurant_id: z.string(),
      city: z.string().optional(),
      max_price: z.number().optional(),
      max_eta_min: z.number().int().optional(),
      min_spice: z.number().int().min(0).max(5).optional(),
      max_spice: z.number().int().min(0).max(5).optional(),
      min_rating: z.number().optional(),
      jain_only: z.boolean().optional(),
      diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().describe('Optional dish filter. Omit for a complete menu unless the user explicitly requests this diet. nonveg returns only non-vegetarian dishes.'),
      exclude_allergens: z.array(z.string()).optional(),
      query: z.string().optional(),
      include_blocked: z.boolean().optional().default(false),
    },
    },
    async (args) => {
      const user = store.getUser(userId);
      traceMenu('mcp_get_menu_received', {
        arguments: args, user_id: user.id, saved_allergens: user.allergens, savedDiet: user.diet,
      });
      const effectiveDiet = user.diet !== 'nonveg' ? stricterDiet(user.diet, args.diet) : args.diet;
      const effectiveAllergens = Array.from(
        new Set([...user.allergens, ...(args.exclude_allergens || [])].map(normalizeAllergen))
      );
      const hasFilters = args.max_price !== undefined || args.max_eta_min !== undefined ||
        args.min_spice !== undefined || args.max_spice !== undefined || args.min_rating !== undefined ||
        args.jain_only === true || effectiveDiet !== undefined || effectiveAllergens.length > 0 || Boolean(args.query);
      const criteria = {
          maxPrice: args.max_price,
          maxEtaMin: args.max_eta_min,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          minRating: args.min_rating,
          jainOnly: args.jain_only,
          diet: effectiveDiet,
          requestedDiet: args.diet,
          excludeAllergens: effectiveAllergens,
          query: args.query,
      };
      const result = getCompleteMenu(args.restaurant_id, criteria);

      if (!result) throw new Error('Unknown restaurant');
      if (args.city && args.city.trim().toLowerCase() !== result.restaurant.city.toLowerCase()) {
        throw new Error(
          `Restaurant '${args.restaurant_id}' is in ${result.restaurant.city}, not the requested city '${args.city.trim()}'.`
        );
      }

      const dishes = result.eligible.map(({ dish, etaMin }) => {
        const safety = evaluateDishAllergySafety(dish, effectiveAllergens);
        return {
          dish_id: dish.id,
          name: dish.name,
          description: dish.description,
          price: dish.price,
          vegetarian: dish.vegType === 'veg',
          veg_type: dish.vegType,
          jain: dish.jainFriendly,
          spice: dish.spiceLevel,
          allergens: dish.allergens,
          ingredients: dish.ingredients?.join(', ') || 'Information not available in dataset',
          peanut_cross_contamination:
            dish.peanutCrossContamination ?? 'Information not available in dataset',
          safety_status: safety.safety_status,
          safety_reason: safety.reason,
          prep_min: dish.prepTimeMinutes,
          eta_min: etaMin,
          rating: dish.rating,
        };
      });

      const payload: Record<string, unknown> = {
        restaurant_id: result.restaurant.id,
        name: result.restaurant.name,
        city: result.restaurant.city,
        is_open: result.restaurant.isOpen,
        applied_filters: !hasFilters ? { catalog: true } : {
          diet: effectiveDiet ?? null,
          max_price: args.max_price ?? null,
          max_eta_min: args.max_eta_min ?? null,
          exclude_allergens: effectiveAllergens,
        },
        total_dishes: result.totalDishes,
        eligible_count: dishes.length,
        filtered_out_count: result.blocked.length,
        ...(dishes.length === 0 && effectiveAllergens.length > 0
          ? {
              verification_notice: `No dish can be verified safe for ${effectiveAllergens.join(', ')} because the dataset lacks ingredient and cross-contamination verification data.`,
            }
          : {}),
        dishes,
      };

      if (args.include_blocked) {
        payload.blocked_dishes = inspectBlockedMenu(args.restaurant_id, criteria, result.blocked, args.diet !== undefined);
      }

      return jsonOk(payload);
    }
  );

  // 4. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      description:
        'Add or update a dish quantity in the cart (>= 1). Enforces diet, allergen, city, food budget, and quantity limits.',
      outputSchema: cartSummarySchema.extend({ profile_budget: z.number() }),
      inputSchema: {
      dish_id: z.string(),
      restaurant_id: z.string().optional(),
      quantity: z.number().int().min(0, 'Quantity cannot be negative').optional().default(1),
      allow_over_budget: z.boolean().optional().default(false),
      confirm_large_quantity: z.boolean().optional().default(false),
      replace_cart: z.boolean().optional().default(false),
      allow_zero_remove: z.boolean().optional().default(false),
    },
    },
    async (args) => {
      if (
        !Number.isInteger(args.quantity) ||
        args.quantity < 0 ||
        (args.quantity === 0 && !args.allow_zero_remove)
      ) {
        throw new Error(`Invalid quantity '${args.quantity}'. Quantity must be at least 1.`);
      }
      if (args.restaurant_id) {
        const dish = MENU_ITEMS.find((item) => item.id.toLowerCase() === args.dish_id.toLowerCase());
        if (dish && dish.restaurantId.toLowerCase() !== args.restaurant_id.trim().toLowerCase()) {
          throw new Error(
            `Dish '${args.dish_id}' belongs to restaurant '${dish.restaurantId}', not the selected restaurant '${args.restaurant_id.trim()}'.`
          );
        }
      }
      const cart = setDishQuantity(
        args.dish_id,
        args.quantity,
        userId,
        Boolean(args.allow_over_budget),
        Boolean(args.confirm_large_quantity),
        undefined,
        undefined,
        Boolean(args.replace_cart)
      );
      return jsonOk({ ...cart, profile_budget: store.getUser(userId).budget });
    }
  );

  // 5. view_cart
  server.registerTool(
    'view_cart',
    { description: 'Show the current cart and itemized total.', inputSchema: {}, outputSchema: cartSummarySchema },
    async () => jsonOk(getCartSummary(userId))
  );

  // 6. preview_order
  server.registerTool(
    'preview_order',
    {
      description: 'Validate cart against all restrictions and budget, and issue a 5-minute confirmation_id.',
      inputSchema: {},
      outputSchema: cartSummarySchema.extend({
        transaction_city: z.string(),
        delivery_address: z.string().nullable(),
        expires_at: z.string(),
        confirmation_id: z.string(),
        needs_large_order_ack: z.boolean(),
        groupShares: z.array(z.object({ name: z.string(), amount: z.number() })).optional(),
      }),
    },
    async () => {
      return jsonOk(previewOrder(userId, undefined, undefined, sessionKey));
    }
  );

  // 7. place_order
  server.registerTool(
    'place_order',
    {
      description: 'Place a previewed order using confirmation_id after explicit user confirmation.',
      inputSchema: {
        confirmation_id: z.string(),
        confirmed: z.literal(true),
        acknowledge_large_order: z.boolean().optional().default(false),
      },
      outputSchema: z.object({
        order_id: z.string(),
        restaurant_id: z.string(),
        restaurant: z.string(),
        items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number(), line_total: z.number() })),
        status: z.literal('PLACED'),
        initial_status: z.literal('PLACED'),
        total: z.number(),
      }),
    },
    async (args) => {
      const order = placeOrderWithConfirmation({
        userId,
        confirmationId: args.confirmation_id,
        sessionKey: resolveAuthenticatedCheckoutKey(userId, sessionKey, args.confirmation_id),
        acknowledgeLargeOrder: args.acknowledge_large_order,
      });
      return jsonOk({
        order_id: order.orderId,
        restaurant_id: order.restaurantId,
        restaurant: order.restaurantName,
        items: order.items.map(i => ({ dish_id: i.itemId, name: i.name, quantity: i.quantity, unit_price: i.unitPrice, line_total: i.lineTotal })),
        status: order.status,
        initial_status: order.status,
        total: order.total,
      });
    }
  );

  server.registerTool(
    'list_orders',
    {
      description: 'List recent orders for the current user with their current statuses.',
      inputSchema: { limit: z.number().int().min(1).max(50).optional() },
      outputSchema: z.object({ orders: z.array(z.object({
        order_id: z.string(), restaurant: z.string(), status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
        total: z.number(), created_at: z.string(),
      })) }),
    },
    async (args) => jsonOk({ orders: getOrderHistory(userId, args.limit) })
  );

  // 8. track_order
  server.registerTool(
    'track_order',
    {
      description: 'Get current status for an order belonging to the user.',
      inputSchema: {
        order_id: z.string(),
      },
      outputSchema: z.object({
        order_id: z.string(),
        status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
        total: z.number(),
        estimated_delivery: z.string(),
      }),
    },
    async (args) => {
      const order = getOrderById(args.order_id, userId);
      if (!order) throw new Error('Order not found');
      return jsonOk({
        order_id: order.orderId,
        status: order.status,
        total: order.total,
        estimated_delivery: order.estimatedDelivery,
      });
    }
  );

  // 9. cancel_order
  server.registerTool(
    'cancel_order',
    {
      description: 'Cancel an order before preparation starts (PLACED or ACCEPTED).',
      inputSchema: {
        order_id: z.string(),
      },
      outputSchema: z.object({
        order_id: z.string(),
        status: z.literal('CANCELLED'),
      }),
    },
    async (args) => {
      const order = cancelOrder(args.order_id, userId);
      return jsonOk({ order_id: order.orderId, status: order.status });
    }
  );

  return server;
}

const router = Router();

export interface McpHttpDependencies {
  createServer: typeof createMcpServerForUser;
  createTransport: () => StreamableHTTPServerTransport;
}

export function createMcpRequestHandler(
  dependencies: McpHttpDependencies = {
    createServer: createMcpServerForUser,
    createTransport: () => new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    }),
  },
) {
  return (req: Request, res: Response): void => {
    let server: McpServer | undefined;
    let transport: StreamableHTTPServerTransport | undefined;
    let cleanupPromise: Promise<void> | undefined;
    const cleanup = (): Promise<void> => {
      if (!cleanupPromise) {
        const activeServer = server;
        const activeTransport = transport;
        const closers: Promise<unknown>[] = [];
        if (activeTransport) closers.push(Promise.resolve().then(() => activeTransport.close()));
        if (activeServer) closers.push(Promise.resolve().then(() => activeServer.close()));
        cleanupPromise = Promise.allSettled([
          ...closers,
        ]).then(() => undefined);
      }
      return cleanupPromise;
    };
    const failSafely = (): void => {
      try {
        if (!res.headersSent) res.status(500).json({ error: 'MCP request failed.' });
        else if (!res.writableEnded) res.end();
      } catch {
        // The peer may already have disconnected; no internal error is returned.
      }
    };

    res.once('close', () => { void cleanup(); });
    void (async () => {
      try {
        let userId: string;
        try {
          userId = verifyBearerToken(req.headers.authorization);
        } catch {
          res.status(401).json({ error: 'unauthorized' });
          return;
        }

        server = dependencies.createServer(
          userId,
          authenticatedSessionKey(userId, req.headers.authorization),
        );
        transport = dependencies.createTransport();
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
      } catch {
        failSafely();
      } finally {
        await cleanup();
      }
    })().catch(failSafely);
  };
}

router.all('/', createMcpRequestHandler());

export default router;
