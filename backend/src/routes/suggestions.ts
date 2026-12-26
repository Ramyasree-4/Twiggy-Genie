import { Router } from 'express';
import { z } from 'zod';
import { verifyBearerToken } from '../services/authService.js';
import { getCities } from '../services/restaurantService.js';
import { currentWeather, foodSuggestions } from '../services/foodSuggestionsService.js';
import { store } from '../store/state.js';

const router = Router();
router.get('/', async (req, res, next) => {
  try {
  const user = store.getUser(verifyBearerToken(req.headers.authorization));
  const parsed = z.object({ city: z.string().optional(), weather: z.enum(['clear', 'hot', 'rain', 'cold', 'live']).optional() }).safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid suggestion options.' }); return; }
  const city = getCities().find(c => c.toLowerCase() === (parsed.data.city ?? user.city).toLowerCase());
  if (!city) { res.status(400).json({ error: 'Choose a supported city.' }); return; }
  const mode = parsed.data.weather ?? 'live';
  const weather = mode === 'live' ? await currentWeather(city) : mode;
  res.json({ ...foodSuggestions(user, city, weather), weather_source: mode === 'live' ? weather ? 'open-meteo' : 'unavailable' : 'selected' });
  } catch (err) { next(err); }
});
export default router;
