import { MENU_ITEMS } from '../data/dataset.js';
import { UserProfile } from '../types/index.js';
import { CITY_CENTERS, filterDishesUniversally } from './guardrailService.js';
import { RESTAURANT_MAP } from './restaurantService.js';

export type Weather = 'clear' | 'hot' | 'rain' | 'cold';
export type MealPeriod = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late';

export function mealPeriod(date: Date): MealPeriod {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(date));
  return hour >= 6 && hour < 11 ? 'breakfast' : hour < 16 && hour >= 11 ? 'lunch' :
    hour >= 16 && hour < 19 ? 'snack' : hour >= 19 && hour < 24 ? 'dinner' : 'late';
}

export function classifyWeather(code: number, temperature: number): Weather {
  if (code >= 51) return 'rain';
  if (temperature >= 32) return 'hot';
  if (temperature <= 20) return 'cold';
  return 'clear';
}

export async function currentWeather(city: string, fetchWeather: typeof fetch = fetch): Promise<Weather | null> {
  const center = CITY_CENTERS[city.toLowerCase()];
  if (!center) return null;
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({ latitude: String(center.lat), longitude: String(center.lng), current: 'temperature_2m,weather_code' }).toString();
    const response = await fetchWeather(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return null;
    const data = await response.json() as { current?: { temperature_2m?: number; weather_code?: number } };
    const t = data.current?.temperature_2m, code = data.current?.weather_code;
    return typeof t === 'number' && Number.isFinite(t) && typeof code === 'number' && Number.isFinite(code)
      ? classifyWeather(code, t) : null;
  } catch { return null; }
}

const MEAL_WORDS: Record<MealPeriod, string[]> = {
  breakfast: ['dosa', 'idli', 'upma', 'poha', 'paratha', 'toast', 'omelette'],
  lunch: ['rice', 'biryani', 'thali', 'roti', 'meal', 'curry'],
  snack: ['chaat', 'samosa', 'sandwich', 'pakora', 'pav', 'fruit'],
  dinner: ['biryani', 'thali', 'curry', 'roti', 'dosa', 'rice'],
  late: ['soup', 'idli', 'dosa', 'sandwich', 'rice'],
};
const WEATHER_WORDS: Record<Weather, string[]> = {
  hot: ['fruit', 'curd', 'salad', 'lassi', 'custard'], rain: ['soup', 'pakora', 'samosa', 'chai'],
  cold: ['soup', 'chai', 'curry', 'paratha'], clear: [],
};

export function foodSuggestions(user: UserProfile, city: string, weather: Weather | null, date = new Date()) {
  const period = mealPeriod(date);
  const { eligible } = filterDishesUniversally({ dishes: MENU_ITEMS, restaurantMap: RESTAURANT_MAP,
    user: { ...user, city }, criteria: { city, openOnly: true } });
  const score = (name: string) => {
    const lower = name.toLowerCase();
    return MEAL_WORDS[period].filter(w => lower.includes(w)).length * 2 +
      (weather ? WEATHER_WORDS[weather].filter(w => lower.includes(w)).length * 3 : 0);
  };
  const seen = new Set<string>();
  const dishes = eligible.sort((a, b) => score(b.dish.name) - score(a.dish.name) || b.dish.rating - a.dish.rating || a.dish.price - b.dish.price)
    .filter(({ dish }) => { const key = dish.name.toLowerCase().replace(/\s*\([^)]*\)\s*/g, '').trim();
      if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 5)
    .map(({ dish, restaurant }) => ({ dish_id: dish.id, name: dish.name, price: dish.price,
      restaurant_id: restaurant.id, restaurant_name: restaurant.name }));
  return { city, period, weather, dishes };
}
