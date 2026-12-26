export type PriceRange = '$' | '$$' | '$$$' | '$$$$';
export type DietaryType = 'veg' | 'non-veg' | 'egg';
export type DietProfile = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type SafetyStatus = 'verified_safe' | 'contains_allergen' | 'unknown' | 'not_applicable';

export interface CustomizationOption {
  id: string;
  name: string;
  priceDelta: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  dietary: DietaryType;
  vegType: 'veg' | 'egg' | 'nonveg';
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null;
  ingredients: string[] | null;
  peanutCrossContamination: string | null;
  available: boolean;
  rating: number;
  prepTimeMinutes: number;
  calories?: number;
  tags: string[];
  sizes?: CustomizationOption[];
  spiceLevels?: string[];
  addOns?: CustomizationOption[];
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  reviewCount?: number;
  openHours: string;
  deliveryTime: string;
  deliveryFee: number;
  priceRange: PriceRange;
  priceBand: number;
  lat: number;
  lng: number;
  isOpen: boolean;
  image: string;
  address: string;
  description: string;
  featured?: boolean;
  tags: string[];
}

export interface CartCustomization {
  size?: string;
  spiceLevel?: string;
  addOns?: string[];
  notes?: string;
}

export interface CartItem {
  cartItemId: string;
  itemId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  dietary: DietaryType;
  customizations: CartCustomization;
  lineTotal: number;
}

export interface CartSummary {
  items: CartItem[];
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantCity: string | null;
  itemCount: number;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
}

export interface GroupPlan {
  participants: string[];
  allocations: Record<string, string[]>;
}

export interface GroupShare {
  name: string;
  amount: number;
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface OrderTimelineStep {
  status: OrderStatus;
  label: string;
  timestamp: string | null;
  completed: boolean;
}

export interface Order {
  orderId: string;
  userId: string;
  createdAt: string;
  updatedAtMs: number;
  status: OrderStatus;
  isDemoOrder: boolean;
  items: CartItem[];
  restaurantId: string;
  restaurantName: string;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
  groupShares?: GroupShare[];
  deliveryAddress: string;
  paymentMethod: string;
  notes?: string;
  estimatedDelivery: string;
  timeline: OrderTimelineStep[];
}

export interface ConfirmationRecord {
  sessionKey?: string;
  confirmationId: string;
  userId: string;
  digest: string;
  effectiveBudget?: number;
  expiresAtMs: number;
  used: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  defaultAddress: string;
  city: string;
  diet: DietProfile;
  allergens: string[];
  budget: number;
  dietaryPreference: 'all' | 'veg' | 'non-veg' | 'egg';
  favoriteRestaurantIds: string[];
}

export interface StoredUser extends UserProfile {
  passwordHash?: string;
}

export interface McpToolTrace {
  tool: string;
  arguments: Record<string, unknown>;
  resultSummary: string;
  result: unknown;
  durationMs: number;
}
