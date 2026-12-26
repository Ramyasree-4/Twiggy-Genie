import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { DietaryType, DietProfile, MenuItem, PriceRange, Restaurant, UserProfile } from '../types/index.js';
import {
  BlockedDishEntry,
  FilteredDishEntry,
  UniversalFilterCriteria,
  computeEtaMinutes,
  checkDishAllowed,
  evaluateDishAllergySafety,
  filterDishesUniversally,
} from './guardrailService.js';

export const RESTAURANT_MAP = new Map<string, Restaurant>(
  RESTAURANTS.map((r) => [r.id, r])
);

export interface RestaurantFilter {
  query?: string;
  cuisine?: string;
  city?: string;
  priceRange?: PriceRange;
  openOnly?: boolean;
  minRating?: number;
  maxPrice?: number;
  dietary?: 'all' | 'veg' | 'jain' | 'eggetarian' | 'egg' | 'nonveg' | 'non-veg';
}

export interface MenuFilter {
  restaurantId: string;
  dietary?: DietaryType | 'all' | 'jain' | 'veg' | 'nonveg' | 'eggetarian';
  category?: string;
  availableOnly?: boolean;
  query?: string;
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  jainOnly?: boolean;
  minRating?: number;
  maxEtaMin?: number;
  excludeAllergens?: string[];
  safeOnly?: boolean;
  user?: UserProfile;
}

export function discoverRestaurants(filter: RestaurantFilter = {}): Restaurant[] {
  const q = filter.query?.trim().toLowerCase();
  const cuisine = filter.cuisine?.trim().toLowerCase();
  const city = filter.city?.trim().toLowerCase();
  const hasDishFilter =
    (filter.maxPrice !== undefined && Number.isFinite(filter.maxPrice) && filter.maxPrice > 0) ||
    (filter.dietary && filter.dietary !== 'all');

  return RESTAURANTS.filter((r) => {
    if (filter.openOnly && !r.isOpen) return false;
    if (filter.priceRange && r.priceRange !== filter.priceRange) return false;
    if (filter.minRating !== undefined && r.rating < filter.minRating) return false;
    if (cuisine && cuisine !== 'all' && !r.cuisine.toLowerCase().includes(cuisine)) return false;
    if (city && city !== 'all' && r.city.toLowerCase() !== city) return false;
    if (q) {
      const hay = `${r.id} ${r.name} ${r.city} ${r.cuisine} ${r.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (hasDishFilter) {
      const matchesDish = MENU_ITEMS.some((d) => {
        if (d.restaurantId !== r.id || !d.available) return false;
        if (filter.maxPrice && d.price > filter.maxPrice) return false;
        if (filter.dietary && filter.dietary !== 'all') {
          if (filter.dietary === 'veg' && d.vegType !== 'veg') return false;
          if (filter.dietary === 'jain' && !(d.vegType === 'veg' && d.jainFriendly)) return false;
          if (
            (filter.dietary === 'egg' || filter.dietary === 'eggetarian') &&
            d.vegType !== 'veg' &&
            d.vegType !== 'egg'
          ) {
            return false;
          }
          if ((filter.dietary === 'nonveg' || filter.dietary === 'non-veg') && d.vegType !== 'nonveg') {
            return false;
          }
        }
        return true;
      });
      if (!matchesDish) return false;
    }
    return true;
  });
}

export function getRestaurantById(id: string): Restaurant | undefined {
  return RESTAURANT_MAP.get(id) || RESTAURANTS.find((r) => r.id.toLowerCase() === id.toLowerCase());
}

export function filterRestaurantsByRating<T extends { rating: number }>(
  restaurants: T[], minimum: number | undefined, exclusive = false
): T[] {
  return restaurants.filter(r => Number.isFinite(r.rating) && (minimum === undefined ||
    (exclusive ? r.rating > minimum : r.rating >= minimum)));
}

export function findRestaurantMention(text: string): Restaurant | undefined {
  const id = text.match(/\bR\d{3,6}\b/i)?.[0];
  if (id) return getRestaurantById(id);
  return [...RESTAURANTS].sort((a, b) => b.name.length - a.name.length).find(r => {
    const escaped = r.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^\\w])${escaped}(?![\\w])`, 'i').test(text);
  });
}

// Restaurant discovery describes records and menu availability, not allergy
// certification. Only individually verified dishes may be shown as suggestions.
export function discoverRestaurantRecords(params: {
  user: UserProfile;
  criteria: UniversalFilterCriteria;
  includeClosed?: boolean;
  priceExclusive?: boolean;
}) {
  const c = params.criteria;
  const query = c.query?.trim().toLowerCase();
  const candidates = RESTAURANTS.filter(r =>
    (params.includeClosed || r.isOpen) &&
    (!c.city || c.ignoreCity || r.city.toLowerCase() === c.city.toLowerCase()) &&
    (!c.cuisine || r.cuisine.toLowerCase().includes(c.cuisine.toLowerCase())) &&
    (c.minRestaurantRating === undefined || (c.minRestaurantRatingExclusive
      ? r.rating > c.minRestaurantRating : r.rating >= c.minRestaurantRating))
  );
  return candidates.flatMap(restaurant => {
    const nameMatch = Boolean(query && `${restaurant.id} ${restaurant.name}`.toLowerCase().includes(query));
    const dishes = MENU_ITEMS.filter(d => d.restaurantId === restaurant.id && d.available);
    const result = filterDishesUniversally({
      dishes, restaurantMap: RESTAURANT_MAP,
      criteria: { ...c, query: nameMatch ? undefined : c.query, ignoreCity: true,
        excludeAllergens: undefined, ignoreOpen: true, enforceUserSafety: false, enforceUserBudget: false },
    });
    const eligible = params.priceExclusive && c.maxPrice !== undefined
      ? result.eligible.filter(({ dish }) => dish.price < c.maxPrice!) : result.eligible;
    const needsDish = Boolean((query && !nameMatch) || c.diet || c.requestedDiet ||
      c.maxPrice !== undefined || c.maxEtaMin !== undefined || c.minSpice !== undefined ||
      c.maxSpice !== undefined || c.jainOnly);
    if (needsDish && !eligible.length) return [];
    const verified = query && !nameMatch ? eligible.filter(({ dish }) => {
      try {
        checkDishAllowed({ ...params.user, city: restaurant.city }, dish, restaurant);
        return dish.price <= params.user.budget && (!c.excludeAllergens?.length ||
          evaluateDishAllergySafety(dish, c.excludeAllergens).safety_status === 'verified_safe');
      } catch { return false; }
    }) : [];
    return [{
      restaurant_id: restaurant.id, name: restaurant.name, city: restaurant.city,
      cuisine: restaurant.cuisine, rating: restaurant.rating, is_open: restaurant.isOpen,
      eta_min: eligible.length ? Math.min(...eligible.map(d => d.etaMin)) : 0,
      matching_dishes: eligible.length,
      ...(verified.length ? { matching_dishes_preview: verified.slice(0, 3).map(({ dish }) =>
        ({ dish_id: dish.id, name: dish.name, price: dish.price })) } : {}),
    }];
  });
}

export function getCompleteMenu(restaurantId: string, criteria: UniversalFilterCriteria = {}): {
  restaurant: Restaurant; eligible: FilteredDishEntry[]; blocked: BlockedDishEntry[]; totalDishes: number;
} | null {
  const restaurant = getRestaurantById(restaurantId);
  if (!restaurant) return null;
  const dishes = MENU_ITEMS.filter(d => d.restaurantId === restaurant.id);
  const { eligible, blocked } = filterDishesUniversally({
    dishes, restaurantMap: RESTAURANT_MAP,
    criteria: { ...criteria, enforceUserSafety: false, enforceUserBudget: false, ignoreCity: true, ignoreOpen: true }
  });
  return { restaurant, eligible, blocked, totalDishes: dishes.length };
}

// Catalog inspection may explain blocked dishes without making them eligible
// for selection. Apply non-allergy filters first so unrelated dishes stay hidden.
export function inspectBlockedMenu(
  restaurantId: string, criteria: UniversalFilterCriteria, blocked: BlockedDishEntry[], matchingOnly = true
) {
  const matching = new Set(getCompleteMenu(restaurantId, { ...criteria, excludeAllergens: [] })
    ?.eligible.map(({ dish }) => dish.id) ?? []);
  return blocked.filter(({ dish }) => !matchingOnly || matching.has(dish.id)).map(({ dish, reason }) => {
    const safety = evaluateDishAllergySafety(dish, criteria.excludeAllergens ?? []);
    return {
      dish_id: dish.id, name: dish.name, price: dish.price, allergens: dish.allergens,
      ingredients: dish.ingredients?.join(', ') || 'Information not available in dataset',
      peanut_cross_contamination: dish.peanutCrossContamination ?? 'Information not available in dataset',
      safety_status: safety.safety_status, safety_reason: safety.reason, blocked_reason: reason,
    };
  });
}

export function getFilteredMenuForUser(params: {
  restaurantId: string;
  user: UserProfile;
  criteria?: UniversalFilterCriteria;
}): {
  restaurant: Restaurant;
  eligible: FilteredDishEntry[];
  blocked: BlockedDishEntry[];
  totalDishes: number;
} | null {
  const restaurant = getRestaurantById(params.restaurantId);
  if (!restaurant) return null;

  const restaurantDishes = MENU_ITEMS.filter((d) => d.restaurantId === restaurant.id);
  const { eligible, blocked } = filterDishesUniversally({
    dishes: restaurantDishes,
    restaurantMap: RESTAURANT_MAP,
    user: params.user,
    criteria: {
      enforceUserSafety: true,
      enforceUserBudget: true,
      ...params.criteria,
    },
  });

  return {
    restaurant,
    eligible,
    blocked,
    totalDishes: restaurantDishes.length,
  };
}

export function searchEligibleRestaurantsForUser(params: {
  user: UserProfile;
  criteria?: UniversalFilterCriteria;
}): Array<{
  restaurant_id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  eta_min: number;
  matching_dishes: number;
  matching_dishes_preview?: Array<{ dish_id: string; name: string; price: number }>;
}> {
  const { eligible } = filterDishesUniversally({
    dishes: MENU_ITEMS,
    restaurantMap: RESTAURANT_MAP,
    user: params.user,
    criteria: {
      openOnly: true,
      enforceUserSafety: true,
      enforceUserBudget: true,
      ...params.criteria,
    },
  });

  const byRestaurant = new Map<
    string,
    {
      restaurant: Restaurant;
      minEta: number;
      count: number;
      dishes: Array<{ dish_id: string; name: string; price: number }>;
    }
  >();

  for (const entry of eligible) {
    const minRating = params.criteria?.minRestaurantRating;
    if (
      minRating !== undefined &&
      (params.criteria?.minRestaurantRatingExclusive
        ? entry.restaurant.rating <= minRating
        : entry.restaurant.rating < minRating)
    ) continue;

    const existing = byRestaurant.get(entry.restaurant.id);
    if (!existing) {
      byRestaurant.set(entry.restaurant.id, {
        restaurant: entry.restaurant,
        minEta: entry.etaMin,
        count: 1,
        dishes: [{ dish_id: entry.dish.id, name: entry.dish.name, price: entry.dish.price }],
      });
    } else {
      existing.minEta = Math.min(existing.minEta, entry.etaMin);
      existing.count += 1;
      if (existing.dishes.length < 3) {
        existing.dishes.push({ dish_id: entry.dish.id, name: entry.dish.name, price: entry.dish.price });
      }
    }
  }

  return Array.from(byRestaurant.values()).map((v) => ({
    restaurant_id: v.restaurant.id,
    name: v.restaurant.name,
    city: v.restaurant.city,
    cuisine: v.restaurant.cuisine,
    rating: v.restaurant.rating,
    is_open: v.restaurant.isOpen,
    eta_min: v.minEta,
    matching_dishes: v.count,
    ...(params.criteria?.query?.trim()
      ? { matching_dishes_preview: v.dishes }
      : {}),
  }));
}

export function browseMenu(filter: MenuFilter): { restaurant: Restaurant; items: MenuItem[] } | null {
  const restaurant = getRestaurantById(filter.restaurantId);
  if (!restaurant) return null;

  const restaurantDishes = MENU_ITEMS.filter((item) => {
    if (item.restaurantId !== restaurant.id) return false;
    if (filter.availableOnly && !item.available) return false;
    if (
      filter.category &&
      filter.category.toLowerCase() !== 'all' &&
      item.category.toLowerCase() !== filter.category.toLowerCase()
    ) {
      return false;
    }
    return true;
  });

  const { eligible } = filterDishesUniversally({
    dishes: restaurantDishes,
    restaurantMap: RESTAURANT_MAP,
    user: filter.user,
    criteria: {
      diet: filter.dietary,
      requestedDiet: filter.dietary === 'nonveg' || filter.dietary === 'non-veg' ? 'nonveg' : undefined,
      maxPrice: filter.maxPrice,
      minSpice: filter.minSpice,
      maxSpice: filter.maxSpice,
      jainOnly: filter.jainOnly,
      minRating: filter.minRating,
      maxEtaMin: filter.maxEtaMin,
      excludeAllergens: filter.excludeAllergens,
      query: filter.query,
      enforceUserSafety: Boolean(filter.safeOnly),
      enforceUserBudget: Boolean(filter.safeOnly),
      ignoreCity: !filter.safeOnly,
      ignoreOpen: !filter.safeOnly,
    },
  });

  return { restaurant, items: eligible.map((e) => e.dish) };
}

export function getMenuItemById(itemId: string): { item: MenuItem; restaurant: Restaurant } | null {
  const item = MENU_ITEMS.find((m) => m.id.toLowerCase() === itemId.toLowerCase());
  if (!item) return null;
  const restaurant = getRestaurantById(item.restaurantId);
  if (!restaurant) return null;
  return { item, restaurant };
}

export interface DishSearchResult {
  dish_id: string;
  name: string;
  restaurant_name: string;
  restaurant_id: string;
  city: string;
  cuisine: string;
  price: number;
  spice_level: number;
  veg_type: MenuItem['vegType'];
  jain_friendly: boolean;
  allergens: string[] | null;
  prep_minutes: number;
  rating: number;
  eta_min: number;
  is_open: boolean;
}

export function searchDishesByCity(params: {
  city: string;
  user: UserProfile;
  diet?: DietProfile;
  requestedDiet?: DietProfile;
  maxPrice?: number;
  priceComparison?: 'lt' | 'lte';
  limit?: number;
  offset?: number;
  query?: string;
  restaurantId?: string;
  cuisine?: string;
  jainOnly?: boolean;
  minSpice?: number;
  maxSpice?: number;
  minRating?: number;
  maxEtaMin?: number;
  openOnly?: boolean;
  excludeAllergens?: string[];
  sortBy?: 'cheapest' | 'best_rated';
  preferLight?: boolean;
  preferSnacks?: boolean;
}): {
  city: string;
  total_matches: number;
  dishes: DishSearchResult[];
  verification_notice?: string;
} {
  const requestedCity = params.city.trim();
  const city = RESTAURANTS.find(
    (restaurant) => restaurant.city.toLowerCase() === requestedCity.toLowerCase()
  )?.city;
  if (!city) {
    throw new Error(`Unsupported city '${requestedCity}'. Supported cities are: ${getCities().join(', ')}.`);
  }
  if (
    params.maxPrice !== undefined &&
    (!Number.isFinite(params.maxPrice) || params.maxPrice <= 0)
  ) {
    throw new Error('Dish search maxPrice must be a positive finite number.');
  }
  for (const [label, value] of [
    ['minSpice', params.minSpice],
    ['maxSpice', params.maxSpice],
  ] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > 5)) {
      throw new Error(`Dish search ${label} must be an integer between 0 and 5.`);
    }
  }
  if (
    params.minSpice !== undefined &&
    params.maxSpice !== undefined &&
    params.minSpice > params.maxSpice
  ) {
    throw new Error('Dish search minSpice cannot exceed maxSpice.');
  }
  if (
    params.minRating !== undefined &&
    (!Number.isFinite(params.minRating) || params.minRating < 0 || params.minRating > 5)
  ) {
    throw new Error('Dish search minRating must be between 0 and 5.');
  }
  if (
    params.maxEtaMin !== undefined &&
    (!Number.isInteger(params.maxEtaMin) || params.maxEtaMin < 1)
  ) {
    throw new Error('Dish search maxEtaMin must be a positive integer.');
  }

  const limit = params.limit ?? 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error('Dish search limit must be an integer between 1 and 50.');
  }
  const requestedRestaurantId = params.restaurantId?.trim();
  let restaurantId: string | undefined;
  if (requestedRestaurantId) {
    const restaurant = getRestaurantById(requestedRestaurantId);
    if (!restaurant) throw new Error(`Unknown restaurant '${requestedRestaurantId}'.`);
    if (restaurant.city.toLowerCase() !== city.toLowerCase()) {
      throw new Error(`Restaurant '${restaurant.id}' is in ${restaurant.city}, not ${city}.`);
    }
    restaurantId = restaurant.id;
  }
  const diet = params.diet ?? params.user.diet;
  const user = { ...params.user, city, diet };
  const { eligible, blocked } = filterDishesUniversally({
    dishes: MENU_ITEMS.filter((dish) => !restaurantId || dish.restaurantId === restaurantId),
    restaurantMap: RESTAURANT_MAP,
    user,
    criteria: {
      city,
      diet,
      requestedDiet: params.requestedDiet,
      cuisine: params.cuisine,
      jainOnly: params.jainOnly,
      minSpice: params.minSpice,
      maxSpice: params.maxSpice,
      minRating: params.minRating,
      maxEtaMin: params.maxEtaMin,
      openOnly: params.openOnly,
      maxPrice: params.maxPrice,
      query: params.query,
      excludeAllergens: params.excludeAllergens,
      ignoreOpen: !params.openOnly,
      enforceUserSafety: true,
      enforceUserBudget: true,
    },
  });
  const dishNameTokens = params.query?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const queryIsDishId = /^d\d{3,6}$/i.test(params.query?.trim() ?? '');
  const matchesDishName = (dish: MenuItem) =>
    dishNameTokens.length === 0 ||
    queryIsDishId ||
    dishNameTokens.every((token) => dish.name.toLowerCase().includes(token));
  const verificationLimitedMatches = blocked.filter(
    ({ dish, restaurant, reason }) =>
      restaurant.city.toLowerCase() === city.toLowerCase() &&
      matchesDishName(dish) &&
      /cannot verify safe|cross-contamination and ingredient verification data are unavailable/i.test(
        reason
      )
  );
  const matches = eligible.filter(({ dish }) =>
    matchesDishName(dish) &&
    (params.priceComparison !== 'lt' ||
      params.maxPrice === undefined ||
      dish.price < params.maxPrice)
  );
  if (params.sortBy === 'cheapest') {
    matches.sort((a, b) => a.dish.price - b.dish.price);
  } else if (params.sortBy === 'best_rated') {
    matches.sort((a, b) => b.dish.rating - a.dish.rating);
  } else if (params.preferSnacks) {
    const snackRank = (dish: MenuItem) => /\b(?:samosa|chaat|vada|idli|momos|bhel|pakora|pav|upma)\b/i.test(dish.name) ? 1 : 0;
    matches.sort((a, b) => snackRank(b.dish) - snackRank(a.dish) || b.dish.rating - a.dish.rating);
  } else if (params.preferLight) {
    // Prefer commonly lighter dishes when the dataset has no calorie information.
    // This is a ranking preference, not a nutritional or safety claim.
    const lightRank = (dish: MenuItem) => {
      if (/\b(?:fried|fry|butter|cream|cheese|loaded)\b/i.test(dish.name)) return 0;
      return /\b(?:idli|idlis|upma|salad|soup|khichdi|pongal|steamed)\b/i.test(dish.name) ? 1 : 0;
    };
    matches.sort((a, b) => lightRank(b.dish) - lightRank(a.dish) || b.dish.rating - a.dish.rating);
  }

  return {
    city,
    total_matches: matches.length,
    ...(verificationLimitedMatches.length > 0
      ? {
          verification_notice: `Safety cannot be confirmed for ${verificationLimitedMatches.length} matching dish(es): the dataset lacks verified ingredient and cross-contamination data for ${params.user.allergens.join(', ')}.`,
        }
      : {}),
    dishes: matches.slice(params.offset ?? 0, (params.offset ?? 0) + limit).map(({ dish, restaurant }) => ({
      dish_id: dish.id,
      name: dish.name,
      restaurant_name: restaurant.name,
      restaurant_id: restaurant.id,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      price: dish.price,
      spice_level: dish.spiceLevel,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      allergens: dish.allergens,
      prep_minutes: dish.prepTimeMinutes,
      rating: dish.rating,
      eta_min: computeEtaMinutes(restaurant, dish.prepTimeMinutes),
      is_open: restaurant.isOpen,
    })),
  };
}

export function searchMenuItems(query: string, dietary?: DietaryType | 'all'): MenuItem[] {
  const q = query.trim().toLowerCase();
  return MENU_ITEMS.filter((item) => {
    if (dietary && dietary !== 'all' && item.dietary !== dietary) return false;
    const hay = `${item.id} ${item.name} ${item.description} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function getCuisines(): string[] {
  return Array.from(new Set(RESTAURANTS.map((r) => r.cuisine))).sort();
}

export function getCities(): string[] {
  return Array.from(new Set(RESTAURANTS.map((r) => r.city))).sort();
}
