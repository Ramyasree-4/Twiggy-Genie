import { Router } from 'express';
import { z } from 'zod';
import { verifyBearerToken } from '../services/authService.js';
import { stricterDiet } from '../services/guardrailService.js';
import { getCities, searchDishesByCity } from '../services/restaurantService.js';
import { store } from '../store/state.js';

const router = Router();
const querySchema = z.object({
  city: z.string().trim().min(1),
  q: z.string().trim().max(100).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  maxPrice: z.coerce.number().positive().optional(),
});

router.get('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a city and valid search filters.' });
    return;
  }
  const { city, q, diet, maxPrice } = parsed.data;
  if (!getCities().some((c) => c.toLowerCase() === city.toLowerCase())) {
    res.status(400).json({ error: 'Unsupported city.' });
    return;
  }
  const user = store.getUser(userId);
  try {
    res.json(searchDishesByCity({
      city, user: { ...user, city }, diet: stricterDiet(user.diet, diet),
      requestedDiet: diet, maxPrice: Math.min(maxPrice ?? user.budget, user.budget),
      query: q || undefined, openOnly: true, limit: 50,
    }));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dish search failed.' });
  }
});

export default router;
