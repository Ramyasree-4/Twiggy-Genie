import { Router } from 'express';
import { resolveOptionalUserId } from '../services/authService.js';
import {
  browseMenu,
  discoverRestaurants,
  getCities,
  getCuisines,
  getMenuItemById,
  getRestaurantById,
  searchEligibleRestaurantsForUser,
} from '../services/restaurantService.js';
import { store } from '../store/state.js';
import { DietaryType, PriceRange } from '../types/index.js';

const router = Router();

router.get('/', (req, res) => {
  const { q, cuisine, city, priceRange, openOnly, safeOnly, maxPrice, maxEtaMin, minRating, dietary } = req.query;

  const invalid = (message: string) => res.status(400).json({ error: 'Invalid restaurant search', details: message });
  if (q !== undefined && (typeof q !== 'string' || q.length > 200)) return invalid('q must be a string up to 200 characters.');
  if (cuisine !== undefined && (typeof cuisine !== 'string' || !cuisine.trim() || cuisine.length > 100)) return invalid('cuisine must be a non-empty string up to 100 characters.');
  if (city !== undefined && (typeof city !== 'string' || !(city.toLowerCase() === 'all' || getCities().some(c => c.toLowerCase() === city.toLowerCase())))) return invalid('city must be one of the supported cities or all.');
  if (priceRange !== undefined && (typeof priceRange !== 'string' || !['$', '$$', '$$$', '$$$$'].includes(priceRange))) return invalid('priceRange is invalid.');
  if (dietary !== undefined && (typeof dietary !== 'string' || !['all', 'veg', 'jain', 'eggetarian', 'egg', 'nonveg', 'non-veg'].includes(dietary))) return invalid('dietary is invalid.');
  if (maxPrice !== undefined && (typeof maxPrice !== 'string' || !Number.isFinite(Number(maxPrice)) || Number(maxPrice) <= 0)) return invalid('maxPrice must be a positive finite number.');
  if (minRating !== undefined && (typeof minRating !== 'string' || !Number.isFinite(Number(minRating)) || Number(minRating) < 0 || Number(minRating) > 5)) return invalid('minRating must be between 0 and 5.');
  if (maxEtaMin !== undefined && (typeof maxEtaMin !== 'string' || !Number.isInteger(Number(maxEtaMin)) || Number(maxEtaMin) < 1)) return invalid('maxEtaMin must be a positive integer.');
  for (const flag of [openOnly, safeOnly]) if (flag !== undefined && flag !== 'true' && flag !== 'false') return invalid('openOnly and safeOnly must be true or false.');

  if (safeOnly === 'true') {
    const userId = resolveOptionalUserId(req.headers.authorization);
    const user = store.getUser(userId);
    const eligible = searchEligibleRestaurantsForUser({
      user,
      criteria: {
        cuisine: typeof cuisine === 'string' && cuisine !== 'All' ? cuisine : undefined,
        city: typeof city === 'string' && city !== 'All' ? city : undefined,
        maxPrice: maxPrice !== undefined ? Number(maxPrice) : undefined,
        maxEtaMin: maxEtaMin !== undefined ? Number(maxEtaMin) : undefined,
        minRating: minRating !== undefined ? Number(minRating) : undefined,
        query: typeof q === 'string' ? q : undefined,
      },
    });
    const restaurants = eligible
      .map((e) => getRestaurantById(e.restaurant_id)!)
      .filter(Boolean);
    res.json({ restaurants, cuisines: getCuisines(), cities: getCities() });
    return;
  }

  const restaurants = discoverRestaurants({
    query: typeof q === 'string' ? q : undefined,
    cuisine: typeof cuisine === 'string' ? cuisine : undefined,
    city: typeof city === 'string' ? city : undefined,
    priceRange:
      typeof priceRange === 'string' && ['$', '$$', '$$$', '$$$$'].includes(priceRange)
        ? (priceRange as PriceRange)
        : undefined,
    openOnly: openOnly === 'true',
    minRating: minRating !== undefined ? Number(minRating) : undefined,
    maxPrice: maxPrice !== undefined && !Number.isNaN(Number(maxPrice)) ? Number(maxPrice) : undefined,
    dietary:
      typeof dietary === 'string' &&
      ['all', 'veg', 'jain', 'eggetarian', 'egg', 'nonveg', 'non-veg'].includes(dietary)
        ? (dietary as 'all' | 'veg' | 'jain' | 'eggetarian' | 'egg' | 'nonveg' | 'non-veg')
        : undefined,
  });
  res.json({ restaurants, cuisines: getCuisines(), cities: getCities() });
});

router.get('/:id', (req, res) => {
  const restaurant = getRestaurantById(req.params.id);
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const userId = resolveOptionalUserId(req.headers.authorization);
  const user = store.getUser(userId);

  const {
    dietary,
    category,
    availableOnly,
    q,
    safeOnly,
    maxPrice,
    minSpice,
    maxSpice,
    jainOnly,
    minRating,
    maxEtaMin,
    excludeAllergens,
  } = req.query;

  const menu = browseMenu({
    restaurantId: req.params.id,
    dietary:
      typeof dietary === 'string' && ['all', 'veg', 'non-veg', 'egg', 'jain', 'nonveg', 'eggetarian'].includes(dietary)
        ? (dietary as DietaryType | 'all')
        : 'all',
    category: typeof category === 'string' ? category : undefined,
    availableOnly: availableOnly === 'true',
    query: typeof q === 'string' ? q : undefined,
    maxPrice: maxPrice !== undefined && !Number.isNaN(Number(maxPrice)) ? Number(maxPrice) : undefined,
    minSpice: minSpice !== undefined && !Number.isNaN(Number(minSpice)) ? Number(minSpice) : undefined,
    maxSpice: maxSpice !== undefined && !Number.isNaN(Number(maxSpice)) ? Number(maxSpice) : undefined,
    jainOnly: jainOnly === 'true',
    minRating: minRating !== undefined && !Number.isNaN(Number(minRating)) ? Number(minRating) : undefined,
    maxEtaMin: maxEtaMin !== undefined && !Number.isNaN(Number(maxEtaMin)) ? Number(maxEtaMin) : undefined,
    excludeAllergens:
      typeof excludeAllergens === 'string' && excludeAllergens.trim()
        ? excludeAllergens.split(',').map((s) => s.trim())
        : undefined,
    safeOnly: safeOnly === 'true',
    user,
  });

  res.json({ restaurant, items: menu?.items ?? [] });
});

router.get('/items/:itemId', (req, res) => {
  const details = getMenuItemById(req.params.itemId);
  if (!details) {
    res.status(404).json({ error: 'Menu item not found' });
    return;
  }
  res.json(details);
});

export default router;
