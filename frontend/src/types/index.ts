export type PriceRange = '$' | '$$' | '$$$' | '$$$$';
export type DietaryType = 'veg' | 'non-veg' | 'egg';

export interface DishSearchResult {
  dish_id: string;
  name: string;
  restaurant_name: string;
  restaurant_id: string;
  city: string;
  price: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  spice_level: number;
  eta_min: number;
}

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
  vegType?: 'veg' | 'egg' | 'nonveg';
  jainFriendly?: boolean;
  spiceLevel?: number;
  allergens?: string[] | null;
  ingredients?: string[] | null;
  peanutCrossContamination?: string | null;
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
  city?: string;
  cuisine: string;
  rating: number;
  reviewCount?: number;
  openHours?: string;
  deliveryTime: string;
  deliveryFee: number;
  priceRange: PriceRange;
  priceBand?: number;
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
  restaurantCity?: string | null;
  itemCount: number;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
}

export interface GroupPlan { participants: string[]; allocations: Record<string, string[]> }
export interface GroupShare { name: string; amount: number }

export interface OrderPreview extends CartSummary {
  groupShares?: Array<{ name: string; amount: number }>;
  transaction_city: string;
  delivery_address: string | null;
  confirmation_id: string;
  expires_at: string;
  needs_large_order_ack: boolean;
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
  groupShares?: Array<{ name: string; amount: number }>;
  orderId: string;
  createdAt: string;
  status: OrderStatus;
  isDemoOrder: boolean;
  items: CartItem[];
  restaurantId: string;
  restaurantName: string;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  paymentMethod: string;
  notes?: string;
  estimatedDelivery: string;
  timeline: OrderTimelineStep[];
}

export type DietProfile = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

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

export interface McpToolTrace {
  tool: string;
  arguments: Record<string, unknown>;
  resultSummary: string;
  result: unknown;
  durationMs: number;
}

export interface AssistantResponse {
  reply: string;
  toolTraces: McpToolTrace[];
  cart: CartSummary;
  providerUsed?: 'openai' | 'gemini' | 'mistral' | 'demo';
  fallbackFrom?: 'openai' | 'gemini' | 'mistral';
  providerError?: boolean;
  providerNotice?: string;
  requiresOrderConfirmation?: boolean;
  confirmationId?: string;
  latestOrderId?: string;
}

export interface ProviderStatusReport {
  defaultProvider: 'auto' | 'openai' | 'gemini' | 'mistral' | 'demo';
  allowDemoFallback: boolean;
  demoMode: boolean;
  providers: {
    openai: { configured: boolean; model: string; status: string; lastError?: string };
    gemini: { configured: boolean; model: string; status: string; lastError?: string };
    mistral: { configured: boolean; model: string; status: string; lastError?: string };
    demo: { configured: boolean; status: string };
  };
}
