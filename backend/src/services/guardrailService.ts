import { DietProfile, MenuItem, Restaurant, SafetyStatus, UserProfile } from '../types/index.js';
import {
  DELIVERY_CITY_STATES, DELIVERY_LOCALITIES, LOCALITY_PIN_CODES, OUTSIDE_DELIVERY_AREAS,
} from '../data/deliveryLocalities.js';

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  'ground nut': 'peanut',
  'ground nuts': 'peanut',
  'ground-nut': 'peanut',
  'ground-nuts': 'peanut',
  milk: 'dairy',
  lactose: 'dairy',
  butter: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  ghee: 'dairy',
  curd: 'dairy',
  yogurt: 'dairy',
  yoghurt: 'dairy',
  cream: 'dairy',
  whey: 'dairy',
  cashews: 'tree nut',
  cashew: 'tree nut',
  almond: 'tree nut',
  almonds: 'tree nut',
  walnut: 'tree nut',
  walnuts: 'tree nut',
  pistachio: 'tree nut',
  pistachios: 'tree nut',
  hazelnut: 'tree nut',
  hazelnuts: 'tree nut',
  pecan: 'tree nut',
  pecans: 'tree nut',
  'brazil nut': 'tree nut',
  'brazil nuts': 'tree nut',
  'tree nuts': 'tree nut',
  tree_nut: 'tree nut',
  eggs: 'egg',
  wheat: 'gluten',
  semolina: 'gluten',
  soya: 'soy',
  prawns: 'shellfish',
  prawn: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/_/g, ' ');
  return ALLERGEN_ALIASES[cleaned] || ALLERGEN_ALIASES[raw.trim().toLowerCase()] || cleaned;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function computeEtaMinutes(restaurant: Restaurant, prepMinutes: number): number {
  const center = CITY_CENTERS[restaurant.city.toLowerCase()];
  if (!center || !restaurant.lat || !restaurant.lng) {
    return prepMinutes + 12;
  }
  const distKm = Math.min(
    12,
    Math.max(0.5, haversineKm(center.lat, center.lng, restaurant.lat, restaurant.lng))
  );
  return prepMinutes + Math.ceil(distKm * 4);
}

export function isDietCompatible(diet: DietProfile, dish: MenuItem): boolean {
  // Both fields are derived from the source classification. If one is absent,
  // invalid, or inconsistent, fail closed for every diet instead of trusting a
  // single manipulated display or canonical field.
  const classificationIsConsistent =
    (dish.vegType === 'veg' && dish.dietary === 'veg') ||
    (dish.vegType === 'egg' && dish.dietary === 'egg') ||
    (dish.vegType === 'nonveg' && dish.dietary === 'non-veg');
  if (!classificationIsConsistent) return false;

  switch (diet) {
    case 'nonveg':
      return true;
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly;
    case 'veg':
      return dish.vegType === 'veg';
  }
}

// Older profiles may have a vegetarian preference without a matching canonical diet.
export function getSavedDiet(user: UserProfile): DietProfile {
  return user.dietaryPreference === 'veg' && user.diet === 'nonveg' ? 'veg' : user.diet;
}

export function evaluateDishAllergySafety(
  dish: MenuItem,
  userAllergens: string[]
): { safety_status: SafetyStatus; reason: string } {
  const normalizedUser = [...new Set(userAllergens.map(normalizeAllergen).filter(Boolean))];
  if (normalizedUser.length === 0) {
    return {
      safety_status: 'not_applicable',
      reason: 'No allergies specified by user; listed allergens are still available in the dish data.',
    };
  }
  const declared = (dish.allergens ?? []).map(normalizeAllergen).filter(Boolean);
  const ingredients = (dish.ingredients ?? []).map(value => value.trim()).filter(value =>
    value && !/^(unknown|n\/?a|none|not available|information not available)/i.test(value)
  );
  // Ingredient declarations can identify an allergen even when the allergen list is missing.
  const ingredientAllergens = ingredients.flatMap(value => {
    const words = value.toLowerCase().match(/[a-z]+/g) ?? [];
    return [...words.map(normalizeAllergen), normalizeAllergen(value)];
  });
  const present = new Set([...declared, ...ingredientAllergens]);
  for (const a of normalizedUser) {
    if (present.has(a)) {
      return {
        safety_status: 'contains_allergen',
        reason: `${dish.name} contains your allergen (${a}).`,
      };
    }
  }

  // The dataset only has a peanut cross-contamination field. It cannot verify
  // other allergens, and an empty ingredient list is not verification.
  const crossContam = dish.peanutCrossContamination?.trim().toLowerCase();
  const peanutVerifiedFree =
    crossContam === 'none' ||
    crossContam === 'verified_free' ||
    crossContam === 'verified_allergen_free';
  if (dish.allergens === null || ingredients.length === 0 ||
      normalizedUser.some(a => a !== 'peanut' || !peanutVerifiedFree)) {
    return {
      safety_status: 'unknown',
      reason: `Unknown allergy safety: ingredient or cross-contamination verification data are unavailable (cannot verify safe for ${normalizedUser.join(', ')}).`,
    };
  }

  return {
    safety_status: 'verified_safe',
    reason: `Verified allergen-free for ${normalizedUser.join(', ')}.`,
  };
}

/**
 * Code-level guardrail enforcement (M5):
 * Never allows closed restaurants, out-of-city restaurants, diet violations,
 * matching allergens, or unknown allergen/cross-contamination status for allergy-sensitive users.
 */
export function checkDishAllowed(
  user: UserProfile,
  dish: MenuItem | undefined,
  restaurant: Restaurant | undefined,
  options: { ignoreCity?: boolean; ignoreOpen?: boolean } = {}
): void {
  if (!dish || !restaurant) {
    throw new Error('Unknown dish or restaurant.');
  }
  if (!options.ignoreOpen && !restaurant.isOpen) {
    throw new Error(`${restaurant.name} is closed.`);
  }
  if (!options.ignoreCity && user.city && restaurant.city.toLowerCase() !== user.city.trim().toLowerCase()) {
    throw new Error(`${restaurant.name} (${restaurant.city}) is outside your city (${user.city}).`);
  }
  const savedDiet = getSavedDiet(user);
  if (!isDietCompatible(savedDiet, dish)) {
    throw new Error(`${dish.name} violates your '${savedDiet}' dietary preference.`);
  }

  if (user.allergens && user.allergens.length > 0) {
    const safety = evaluateDishAllergySafety(dish, user.allergens);
    if (safety.safety_status !== 'verified_safe') {
      throw new Error(safety.reason);
    }
  }
}

export const MAX_ITEM_QUANTITY = 20;
export const LARGE_QUANTITY_THRESHOLD = 10;

export function validateQuantity(
  quantity: number,
  confirmLargeQuantity: boolean = false,
  allowZero: boolean = true
): number {
  const minVal = allowZero ? 0 : 1;
  if (!Number.isInteger(quantity) || quantity < minVal) {
    throw new Error(
      allowZero
        ? `Invalid quantity '${quantity}'. Quantity must be a non-negative integer.`
        : `Invalid quantity '${quantity}'. Quantity must be a positive integer (>= 1).`
    );
  }
  if (quantity > MAX_ITEM_QUANTITY) {
    throw new Error(
      `Quantity ${quantity} exceeds the maximum allowed limit of ${MAX_ITEM_QUANTITY} per dish.`
    );
  }
  if (quantity > LARGE_QUANTITY_THRESHOLD && !confirmLargeQuantity) {
    throw new Error(
      `Quantity ${quantity} is unusually large (above ${LARGE_QUANTITY_THRESHOLD}). Please confirm before adding.`
    );
  }
  return quantity;
}

export function computeEffectiveBudget(
  savedBudget: number,
  turnBudget?: number
): number {
  if (turnBudget !== undefined && Number.isFinite(turnBudget) && turnBudget > 0) {
    return Math.min(savedBudget, turnBudget);
  }
  return savedBudget;
}

const DIET_STRICTNESS: Record<DietProfile, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function stricterDiet(a: DietProfile, b?: DietProfile): DietProfile {
  if (!b) return a;
  return DIET_STRICTNESS[b] > DIET_STRICTNESS[a] ? b : a;
}

export function checkBudgetAllowed(
  user: UserProfile,
  projectedFoodSubtotal: number,
  allowOverBudget: boolean = false,
  turnBudget?: number
): void {
  const effectiveBudget = computeEffectiveBudget(user.budget, turnBudget);
  if (projectedFoodSubtotal > effectiveBudget) {
    throw new Error(
      `Projected food subtotal ₹${projectedFoodSubtotal.toFixed(2)} exceeds your food budget of ₹${effectiveBudget.toFixed(2)}.`
    );
  }
}

export function validateDeliveryAddressForCity(
  address: string,
  targetCity: string,
  supportedCities: string[],
  savedProfileCity?: string
): void {
  const trimmed = address.trim();
  if (trimmed.length < 3) {
    throw new Error(`Please provide a valid ${targetCity} delivery address.`);
  }
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normalized = normalize(trimmed);
  const contains = (name: string) => (' ' + normalized + ' ').includes(' ' + normalize(name) + ' ');
  const target = targetCity.toLowerCase();
  const otherCity = supportedCities.find((city) => city.toLowerCase() !== target && contains(city));
  const otherLocalityCity = Object.entries(DELIVERY_LOCALITIES).find(
    ([city, localities]) => city.toLowerCase() !== target && localities.some(contains)
  )?.[0];
  const outside = OUTSIDE_DELIVERY_AREAS.find(contains);
  const conflictingCity = otherCity || otherLocalityCity || outside;
  if (conflictingCity) {
    throw new Error(
      `Delivery address "${trimmed}" is in ${conflictingCity}, but your order is from ${targetCity}. Please enter a valid ${targetCity} delivery address.`
    );
  }
  if (savedProfileCity && savedProfileCity.toLowerCase() !== target) {
    throw new Error(`Please confirm or update your delivery address for ${targetCity}; your saved profile city is ${savedProfileCity}.`);
  }
  const localities = Object.entries(DELIVERY_LOCALITIES).find(([city]) => city.toLowerCase() === target)?.[1] ?? [];
  const matchedLocalities = localities.filter(contains);
  const targetState = Object.entries(DELIVERY_CITY_STATES).find(([city]) => city.toLowerCase() === target)?.[1];
  const otherState = [...new Set(Object.values(DELIVERY_CITY_STATES))]
    .find((state) => state !== targetState && contains(state));
  if (otherState) {
    throw new Error(`Delivery address is in ${otherState}, but your order is from ${targetCity}. Please update the address.`);
  }
  const pins = normalized.match(/\b[1-9]\d{5}\b/g) || [];
  if (pins.length && !matchedLocalities.some((locality) =>
    pins.every((pin) => LOCALITY_PIN_CODES[locality]?.includes(pin))
  )) {
    throw new Error(`Please confirm or update your delivery address for ${targetCity}. The PIN and locality could not be verified together.`);
  }
  if (!matchedLocalities.length) {
    throw new Error(`Please confirm or update your delivery address for ${targetCity}. Its locality could not be verified.`);
  }
}

export interface UniversalFilterCriteria {
  diet?: DietProfile | 'all' | 'non-veg' | 'egg';
  requestedDiet?: DietProfile;
  excludeAllergens?: string[];
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  jainOnly?: boolean;
  cuisine?: string;
  city?: string;
  openOnly?: boolean;
  maxEtaMin?: number;
  minRating?: number;
  minRestaurantRating?: number;
  minRestaurantRatingExclusive?: boolean;
  query?: string;
  enforceUserSafety?: boolean;
  enforceUserBudget?: boolean;
  ignoreCity?: boolean;
  ignoreOpen?: boolean;
}

export interface FilteredDishEntry {
  dish: MenuItem;
  restaurant: Restaurant;
  etaMin: number;
}

export interface BlockedDishEntry extends FilteredDishEntry {
  reason: string;
}

/**
 * Centralized Universal Filtering Engine used by MCP tools, REST API, and Genie AI.
 */
export function filterDishesUniversally(params: {
  dishes: MenuItem[];
  restaurantMap: Map<string, Restaurant>;
  user?: UserProfile;
  criteria?: UniversalFilterCriteria;
}): {
  eligible: FilteredDishEntry[];
  blocked: BlockedDishEntry[];
} {
  const { dishes, restaurantMap, user } = params;
  const c = params.criteria ?? {};
  const enforceSafety = c.enforceUserSafety !== false;
  const enforceBudget = c.enforceUserBudget !== false;

  const extraAllergens = (c.excludeAllergens || []).map(normalizeAllergen);
  const queryLower = c.query?.trim().toLowerCase();
  const cuisineLower = c.cuisine?.trim().toLowerCase();
  const cityLower = c.city?.trim().toLowerCase();

  const normalizedFilterDiet: DietProfile | null =
    c.diet && c.diet !== 'all'
      ? c.diet === 'non-veg'
        ? 'nonveg'
        : c.diet === 'egg'
          ? 'eggetarian'
          : (c.diet as DietProfile)
      : null;

  const eligible: FilteredDishEntry[] = [];
  const blocked: BlockedDishEntry[] = [];

  for (const dish of dishes) {
    const restaurant = restaurantMap.get(dish.restaurantId);
    if (!restaurant) continue;

    const etaMin = computeEtaMinutes(restaurant, dish.prepTimeMinutes);
    let blockReason: string | null = null;

    // 1. User-level mandatory safety guardrails (cannot be bypassed by filters)
    if (user && enforceSafety) {
      try {
        checkDishAllowed(user, dish, restaurant, {
          ignoreCity: c.ignoreCity,
          ignoreOpen: c.ignoreOpen,
        });
      } catch (err) {
        blockReason = err instanceof Error ? err.message : 'Blocked by user safety profile';
      }
    }

    // 2. Budget enforcement
    if (!blockReason && user && enforceBudget && dish.price > user.budget) {
      blockReason = `Price ₹${dish.price.toFixed(2)} exceeds budget ₹${user.budget.toFixed(2)}`;
    }

    // 3. Explicit filter constraints (can only narrow further, never bypass safety)
    if (!blockReason && c.openOnly && !restaurant.isOpen) {
      blockReason = `${restaurant.name} is closed`;
    }
    if (!blockReason && cityLower && cityLower !== 'all' && restaurant.city.toLowerCase() !== cityLower) {
      blockReason = `Outside requested city (${c.city})`;
    }
    if (!blockReason && cuisineLower && cuisineLower !== 'all' && !restaurant.cuisine.toLowerCase().includes(cuisineLower)) {
      blockReason = `Cuisine mismatch`;
    }
    if (!blockReason && normalizedFilterDiet && !isDietCompatible(normalizedFilterDiet, dish)) {
      blockReason = `Does not match ${normalizedFilterDiet} diet filter`;
    }
    if (!blockReason && c.requestedDiet === 'nonveg' && dish.vegType !== 'nonveg') {
      blockReason = 'Does not match requested non-vegetarian dishes';
    }
    if (!blockReason && c.jainOnly && (!dish.jainFriendly || dish.vegType !== 'veg')) {
      blockReason = `Not Jain-friendly`;
    }
    if (!blockReason && extraAllergens.length > 0) {
      const extraSafety = evaluateDishAllergySafety(dish, extraAllergens);
      if (extraSafety.safety_status !== 'verified_safe') {
        blockReason = extraSafety.reason;
      }
    }
    if (!blockReason && c.maxPrice !== undefined && dish.price > c.maxPrice) {
      blockReason = `Exceeds max price ₹${c.maxPrice}`;
    }
    if (!blockReason && c.minSpice !== undefined && dish.spiceLevel < c.minSpice) {
      blockReason = `Spice level ${dish.spiceLevel} below ${c.minSpice}`;
    }
    if (!blockReason && c.maxSpice !== undefined && dish.spiceLevel > c.maxSpice) {
      blockReason = `Spice level ${dish.spiceLevel} above ${c.maxSpice}`;
    }
    if (!blockReason && c.maxEtaMin !== undefined && etaMin > c.maxEtaMin) {
      blockReason = `ETA ${etaMin} min exceeds ${c.maxEtaMin} min`;
    }
    if (!blockReason && c.minRating !== undefined && dish.rating < c.minRating) {
      blockReason = `Rating ${dish.rating} below ${c.minRating}`;
    }
    if (!blockReason && queryLower) {
      const hay = `${dish.id} ${dish.name} ${dish.description} ${dish.category} ${restaurant.name} ${restaurant.cuisine}`.toLowerCase();
      if (!hay.includes(queryLower)) {
        blockReason = `Does not match search query`;
      }
    }

    if (blockReason) {
      blocked.push({ dish, restaurant, etaMin, reason: blockReason });
    } else {
      eligible.push({ dish, restaurant, etaMin });
    }
  }

  return { eligible, blocked };
}
