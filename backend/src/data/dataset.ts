import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DietaryType, MenuItem, PriceRange, Restaurant } from '../types/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../data/twiggy_genie_v1');

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description?: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours?: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  ingredients?: string[] | null;
  peanut_cross_contamination?: string | null;
  price: number;
  prep_minutes: number;
  rating: number;
}

const BAND_TO_PRICE: Record<number, PriceRange> = {
  1: '$',
  2: '$$',
  3: '$$$',
  4: '$$$$',
};

const CUISINE_IMAGES: Record<string, string> = {
  'South Indian': 'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=80',
  'North Indian': 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80',
  Biryani: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=900&q=80',
  Chinese: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=80',
  'Street Food': 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80',
  Desserts: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80',
  Healthy: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80',
  Seafood: 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=900&q=80',
};

function getDishImage(name: string, cuisine: string): string {
  const n = name.toLowerCase();
  if (n.includes('dosa') || n.includes('uttapam')) {
    return 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('idli') || n.includes('vada') || n.includes('upma') || n.includes('pongal')) {
    return 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('biryani') || n.includes('pulao') || n.includes('rice')) {
    return 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('chicken') || n.includes('mutton') || n.includes('butter')) {
    return 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('paneer') || n.includes('tikka') || n.includes('dal') || n.includes('palak')) {
    return 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('noodle') || n.includes('hakka') || n.includes('chow') || n.includes('manchurian') || n.includes('momos')) {
    return 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('samosa') || n.includes('chaat') || n.includes('pav') || n.includes('bhaji') || n.includes('bhel') || n.includes('puri')) {
    return 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('fish') || n.includes('prawn') || n.includes('crab') || n.includes('shrimp')) {
    return 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('salad') || n.includes('bowl') || n.includes('quinoa') || n.includes('soup')) {
    return 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80';
  }
  if (n.includes('cake') || n.includes('jamun') || n.includes('halwa') || n.includes('ice') || n.includes('kheer') || n.includes('brownie') || n.includes('tiramisu')) {
    return 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=800&q=80';
  }
  return CUISINE_IMAGES[cuisine] || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80';
}

export function loadDataset(): {
  restaurants: Restaurant[];
  items: MenuItem[];
  datasetLoaded: boolean;
  missingFiles: string[];
} {
  const restPath = process.env.RESTAURANTS_JSON_PATH || path.join(DATA_DIR, 'restaurants.json');
  const dishPath = process.env.DISHES_JSON_PATH || path.join(DATA_DIR, 'dishes.json');

  const missingFiles: string[] = [];
  if (!fs.existsSync(restPath)) missingFiles.push('data/twiggy_genie_v1/restaurants.json');
  if (!fs.existsSync(dishPath)) missingFiles.push('data/twiggy_genie_v1/dishes.json');

  if (missingFiles.length > 0) {
    return { restaurants: [], items: [], datasetLoaded: false, missingFiles };
  }

  const rawRestaurants = JSON.parse(fs.readFileSync(restPath, 'utf-8')) as RawRestaurant[];
  const rawDishes = JSON.parse(fs.readFileSync(dishPath, 'utf-8')) as RawDish[];

  const restaurantCuisineMap = new Map<string, string>();
  const restaurants: Restaurant[] = rawRestaurants.map((r, idx) => {
    restaurantCuisineMap.set(r.id, r.cuisine);
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: Number(r.rating),
      openHours: r.open_hours || 'Information not available',
      deliveryTime: 'Prep + travel time',
      deliveryFee: 0,
      priceRange: BAND_TO_PRICE[r.price_band] || '$$',
      priceBand: r.price_band,
      lat: r.lat,
      lng: r.lng,
      isOpen: Boolean(r.is_open),
      image: CUISINE_IMAGES[r.cuisine] || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
      address: r.city,
      description: r.description || 'Information not available',
      featured: idx < 6 && Boolean(r.is_open),
      tags: [r.cuisine, r.city, r.open_hours || ''].filter(Boolean),
    };
  });

  const items: MenuItem[] = rawDishes.map((d) => {
    const dietary: DietaryType =
      d.veg_type === 'veg' ? 'veg' : d.veg_type === 'egg' ? 'egg' : 'non-veg';
    const allergens = Array.isArray(d.allergens) ? d.allergens : null;
    const ingredients = Array.isArray(d.ingredients) ? d.ingredients : null;
    const peanutCrossContamination =
      typeof d.peanut_cross_contamination === 'string' && d.peanut_cross_contamination.trim()
        ? d.peanut_cross_contamination.trim()
        : null;
    const cuisine = restaurantCuisineMap.get(d.restaurant_id) || '';

    return {
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      description: `${d.veg_type.toUpperCase()} • Spice ${d.spice_level}/5${
        d.jain_friendly ? ' • Jain Friendly' : ''
      }${
        allergens === null
          ? ' • Allergens: Unknown'
          : allergens.length > 0
            ? ` • Allergens: ${allergens.join(', ')}`
            : ' • Allergens: None listed in dataset'
      }`,
      price: Number(d.price),
      image: getDishImage(d.name, cuisine),
      category: d.veg_type === 'veg' ? 'Veg' : d.veg_type === 'egg' ? 'Eggetarian' : 'Non-Veg',
      dietary,
      vegType: d.veg_type,
      jainFriendly: Boolean(d.jain_friendly),
      spiceLevel: Number(d.spice_level),
      allergens,
      ingredients,
      peanutCrossContamination,
      available: true,
      rating: Number(d.rating),
      prepTimeMinutes: Number(d.prep_minutes),
      tags: [
        d.veg_type,
        ...(d.jain_friendly ? ['Jain'] : []),
        `Spice ${d.spice_level}/5`,
        ...(allergens && allergens.length > 0 ? allergens.map((a) => `Contains ${a}`) : []),
      ],
    };
  });

  return { restaurants, items, datasetLoaded: true, missingFiles: [] };
}

const loaded = loadDataset();
export const RESTAURANTS: Restaurant[] = loaded.restaurants;
export const MENU_ITEMS: MenuItem[] = loaded.items;
export const DATASET_STATUS = {
  loaded: loaded.datasetLoaded,
  missingFiles: loaded.missingFiles,
  restaurantCount: loaded.restaurants.length,
  dishCount: loaded.items.length,
  cities: Array.from(new Set(loaded.restaurants.map((r) => r.city))),
};
