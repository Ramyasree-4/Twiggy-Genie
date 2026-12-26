import { Router } from 'express';
import { z } from 'zod';
import { sanitizeUser, verifyBearerToken } from '../services/authService.js';
import { getCities, getRestaurantById } from '../services/restaurantService.js';
import { normalizeAllergen } from '../services/guardrailService.js';
import { persistState, store } from '../store/state.js';

const router = Router();

const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(5).max(30).optional(),
  defaultAddress: z.string().min(3).max(250).optional(),
  city: z.string().min(1).max(100).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().optional(),
  dietaryPreference: z.enum(['all', 'veg', 'non-veg', 'egg']).optional(),
});

router.get('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  res.json({ user: sanitizeUser(store.getUser(userId)) });
});

router.patch('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update', details: parsed.error.flatten() });
    return;
  }
  const current = store.getUser(userId);
  const updates = { ...parsed.data };
  // Keep the legacy preference and the canonical diet in sync on explicit
  // profile edits. Preserve Jain when the canonical diet is supplied.
  const legacyDiet = updates.dietaryPreference === 'veg' ? 'veg' :
    updates.dietaryPreference === 'egg' ? 'eggetarian' :
      updates.dietaryPreference === 'all' || updates.dietaryPreference === 'non-veg' ? 'nonveg' : undefined;
  if (!updates.diet && legacyDiet) updates.diet = legacyDiet;
  if (updates.diet) {
    updates.dietaryPreference = updates.diet === 'veg' || updates.diet === 'jain' ? 'veg' :
      updates.diet === 'eggetarian' ? 'egg' : 'all';
  }
  if (updates.city) {
    const city = getCities().find(
      (supportedCity) => supportedCity.toLowerCase() === updates.city?.toLowerCase()
    );
    if (!city) {
      res.status(400).json({ error: `Unsupported city. Choose one of: ${getCities().join(', ')}.` });
      return;
    }
    updates.city = city;
  }
  if (updates.email) {
    updates.email = updates.email.trim().toLowerCase();
    const duplicate = Array.from(store.users.values()).some(
      (user) => user.id !== current.id && user.email.toLowerCase() === updates.email
    );
    if (duplicate) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
  }
  const updated = { ...current, ...updates };
  store.users.set(current.id, updated);
  if (updates.diet !== undefined && updates.diet !== current.diet) {
    store.invalidateCartConfirmations(userId);
    const belongsToUser = (key: string) => key === userId || key.startsWith(userId + ':');
    for (const key of store.sessionDiets.keys()) {
      if (belongsToUser(key)) store.sessionDiets.delete(key);
    }
    for (const key of store.sessionLastDishSearch.keys()) {
      if (belongsToUser(key)) store.sessionLastDishSearch.delete(key);
    }
  }
  if (updates.budget !== undefined) {
    if (updates.budget !== current.budget) store.invalidateCartConfirmations(userId);
    const belongsToUser = (key: string) => key === userId || key.startsWith(userId + ':');
    // Session caps and pagination snapshots may have been clamped to an older
    // profile budget. A saved budget starts a fresh budget context.
    for (const key of store.sessionBudgets.keys()) {
      if (belongsToUser(key)) store.sessionBudgets.delete(key);
    }
    for (const key of store.sessionLastDishSearch.keys()) {
      if (belongsToUser(key)) store.sessionLastDishSearch.delete(key);
    }
  }
  if (updates.allergens !== undefined) {
    const previous = new Set(current.allergens.map(normalizeAllergen));
    const next = new Set(updated.allergens.map(normalizeAllergen));
    const removed = new Set([...previous].filter(a => !next.has(a)));
    const changed = removed.size > 0 || [...next].some(a => !previous.has(a));
    if (changed) {
      const belongsToUser = (key: string) => key === userId || key.startsWith(userId + ':');
      // Older sessions may contain a copy of the saved profile's allergens.
      for (const [key, allergens] of store.sessionAllergens) {
        if (!belongsToUser(key)) continue;
        const remaining = allergens.filter(a => !removed.has(normalizeAllergen(a)));
        if (remaining.length) store.sessionAllergens.set(key, remaining);
        else store.sessionAllergens.delete(key);
      }
      // Pagination snapshots also contain the previous effective filters.
      for (const key of store.sessionLastDishSearch.keys()) {
        if (belongsToUser(key)) store.sessionLastDishSearch.delete(key);
      }
    }
  }
  persistState();
  res.json({ user: sanitizeUser(updated) });
});

router.post('/favorites/:restaurantId', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const restaurant = getRestaurantById(req.params.restaurantId);
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const user = store.getUser(userId);
  const idx = user.favoriteRestaurantIds.indexOf(restaurant.id);
  if (idx === -1) {
    user.favoriteRestaurantIds.push(restaurant.id);
  } else {
    user.favoriteRestaurantIds.splice(idx, 1);
  }
  persistState();
  res.json({ favoriteRestaurantIds: user.favoriteRestaurantIds });
});

export default router;
