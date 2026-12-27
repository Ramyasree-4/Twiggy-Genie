import {
  AssistantResponse,
  CartCustomization,
  CartSummary,
  DietaryType,
  MenuItem,
  OrderPreview,
  Order,
  PriceRange,
  Restaurant,
  UserProfile,
} from '../types';
import { resolveApiBase } from './baseUrl';

const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE_URL);

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('tg_token') : null;
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (
      res.status === 401 &&
      token &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/signup') &&
      !path.startsWith('/auth/logout')
    ) {
      window.dispatchEvent(new Event('tg:unauthorized'));
    }
    const msg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  getGroupPlan: () => request<{ plan: import('../types').GroupPlan | null; shares: import('../types').GroupShare[] }>('/cart/group'),
  saveGroupPlan: (plan: import('../types').GroupPlan) => request<{ plan: import('../types').GroupPlan; shares: import('../types').GroupShare[] }>('/cart/group', { method: 'PUT', body: JSON.stringify(plan) }),
  removeGroupPlan: () => request<{ plan: null; shares: [] }>('/cart/group', { method: 'DELETE' }),
  getSuggestions: (city: string, weather: string) => request<{
    city: string; period: string; weather: string | null; weather_source: string;
    dishes: Array<{ dish_id: string; name: string; price: number; restaurant_id: string; restaurant_name: string }>;
  }>(`/suggestions?${new URLSearchParams({ city, weather })}`),
  getDishes: (params: { city: string; q?: string; diet?: string; maxPrice?: number }) => {
    const query = new URLSearchParams({ city: params.city });
    if (params.q) query.set('q', params.q);
    if (params.diet) query.set('diet', params.diet);
    if (params.maxPrice) query.set('maxPrice', String(params.maxPrice));
    return request<{ dishes: import('../types').DishSearchResult[]; total_matches: number; verification_notice?: string }>(
      `/dishes?${query}`
    );
  },
  getHealth: () =>
    request<{
      status: string;
      demoMode: boolean;
      llmConfigured: boolean;
      providers?: { gemini: boolean; mistral: boolean };
    }>('/health'),

  getProviderStatus: () => request<import('../types').ProviderStatusReport>('/providers/status'),

  getRestaurants: (params?: {
    q?: string;
    cuisine?: string;
    city?: string;
    priceRange?: PriceRange | '';
    openOnly?: boolean;
    maxPrice?: number;
    dietary?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.cuisine && params.cuisine !== 'All') sp.set('cuisine', params.cuisine);
    if (params?.city && params.city !== 'All') sp.set('city', params.city);
    if (params?.priceRange) sp.set('priceRange', params.priceRange);
    if (params?.openOnly) sp.set('openOnly', 'true');
    if (params?.maxPrice && params.maxPrice > 0) sp.set('maxPrice', String(params.maxPrice));
    if (params?.dietary && params.dietary !== 'all') sp.set('dietary', params.dietary);
    const qs = sp.toString();
    return request<{ restaurants: Restaurant[]; cuisines: string[]; cities: string[] }>(
      `/restaurants${qs ? `?${qs}` : ''}`
    );
  },

  getRestaurantMenu: (
    id: string,
    params?: { dietary?: DietaryType | 'all'; availableOnly?: boolean; q?: string }
  ) => {
    const sp = new URLSearchParams();
    if (params?.dietary && params.dietary !== 'all') sp.set('dietary', params.dietary);
    if (params?.availableOnly) sp.set('availableOnly', 'true');
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<{ restaurant: Restaurant; items: MenuItem[] }>(
      `/restaurants/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`
    );
  },

  getCart: () => request<CartSummary>('/cart'),

  addToCart: (payload: {
    itemId: string;
    quantity?: number;
    replaceCart?: boolean;
    activeCity?: string;
    customizations?: CartCustomization;
  }) =>
    request<CartSummary>('/cart/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCartItem: (cartItemId: string, quantity: number, confirmLargeQuantity = false) =>
    request<CartSummary>(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity, confirmLargeQuantity }),
    }),

  removeCartItem: (cartItemId: string) =>
    request<CartSummary>(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'DELETE',
    }),

  clearCart: () => request<CartSummary>('/cart', { method: 'DELETE' }),

  getOrders: () => request<{ orders: Order[] }>('/orders'),

  previewOrder: () =>
    request<OrderPreview>('/orders/preview', {
      method: 'POST',
    }),

  placeOrder: (payload: {
    confirmed: boolean;
    confirmationId: string;
    acknowledgeLargeOrder?: boolean;
    deliveryAddress?: string;
    paymentMethod?: string;
    notes?: string;
  }) =>
    request<{ order: Order }>('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  advanceOrderStatus: (orderId: string) =>
    request<{ order: Order }>(`/orders/${encodeURIComponent(orderId)}/advance`, {
      method: 'POST',
    }),

  cancelOrder: (orderId: string) =>
    request<{ order: Order }>(`/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    }),

  signup: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    defaultAddress: string;
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    budget: number;
  }) =>
    request<{ user: UserProfile }>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: UserProfile; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  getUser: () => request<{ user: UserProfile }>('/user'),

  updateUser: (payload: Partial<UserProfile>) =>
    request<{ user: UserProfile }>('/user', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  toggleFavorite: (restaurantId: string) =>
    request<{ favoriteRestaurantIds: string[] }>(
      `/user/favorites/${encodeURIComponent(restaurantId)}`,
      { method: 'POST' }
    ),

  sendAssistantCommand: (
    command: string,
    provider: 'auto' | 'openai' | 'gemini' | 'mistral' | 'demo' = 'auto',
    sessionId?: string,
    selectedCity?: string,
    confirmationId?: string
  ) =>
    request<AssistantResponse>('/assistant/command', {
      method: 'POST',
      body: JSON.stringify({
        command,
        provider,
        ...(sessionId ? { sessionId } : {}),
        ...(selectedCity ? { selectedCity } : {}),
        ...(confirmationId ? { confirmationId } : {}),
      }),
    }),

  sendContactMessage: (payload: {
    name: string;
    email: string;
    subject: string;
    message: string;
  }) =>
    request<{ success: boolean; message: string; id: string }>('/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
