import crypto from 'crypto';
import { env } from '../config/env.js';
import { DEFAULT_DEMO_USER_ID, store } from '../store/state.js';
import { CartSummary, Order, OrderStatus, UserProfile } from '../types/index.js';
import { clearCart, getCartSummary } from './cartService.js';
import { calculateGroupShares } from './groupOrderService.js';
import {
  checkBudgetAllowed,
  checkDishAllowed,
  computeEtaMinutes,
  validateDeliveryAddressForCity,
} from './guardrailService.js';
import { getCities, getMenuItemById, getRestaurantById } from './restaurantService.js';
import { persistState } from '../store/state.js';

// Explicit IDs can move between the website, MCP and assistant in the same
// authenticated login. A chat-scoped ID must belong to that login.
export function resolveAuthenticatedCheckoutKey(userId: string, authenticatedKey: string, confirmationId: string): string {
  const record = store.confirmations.get(confirmationId);
  return record?.userId === userId && record.sessionKey &&
    (record.sessionKey === authenticatedKey || record.sessionKey.startsWith(authenticatedKey + ':'))
    ? record.sessionKey : authenticatedKey;
}

const ACTIVE_FLOW: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Order placed and awaiting restaurant acceptance',
  ACCEPTED: 'Restaurant accepted your order',
  PREPARING: 'Kitchen is preparing your dishes',
  OUT_FOR_DELIVERY: 'Delivery partner is on the way',
  DELIVERED: 'Delivered to your doorstep',
  CANCELLED: 'Order cancelled',
};

function cartCityFallback(userId: string): string | undefined {
  const items = store.getUserCart(userId);
  if (items.length === 0) return undefined;
  return getRestaurantById(items[0].restaurantId)?.city;
}

function computeDigest(
  user: UserProfile,
  cart: CartSummary,
  transactionCity?: string,
  effectiveBudget?: number
): string {
  const payload = {
    items: cart.items.map((i) => ({ id: i.itemId, q: i.quantity, p: i.unitPrice, restaurant: i.restaurantId, customizations: i.customizations })),
    total: cart.total,
    groupPlan: store.groupPlans.get(user.id) ?? null,
    diet: user.diet,
    allergens: [...user.allergens].sort(),
    city: transactionCity || cart.restaurantCity || user.city,
    budget: Math.min(effectiveBudget ?? user.budget, user.budget),
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function validateAllCartRestrictions(
  user: UserProfile,
  cart: CartSummary,
  effectiveBudget?: number,
  activeCity?: string
): string {
  if (cart.items.length === 0 || !cart.restaurantId || !cart.restaurantName) {
    throw new Error('Cart is empty.');
  }
  const transactionCity = activeCity || cart.restaurantCity || user.city;
  const effectiveUser = { ...user, city: transactionCity };
  for (const ci of cart.items) {
    const found = getMenuItemById(ci.itemId);
    checkDishAllowed(effectiveUser, found?.item, found?.restaurant);
    if (found) {
      const currentPrice = Math.round(found.item.price * 100) / 100;
      const currentLineTotal = Math.round(currentPrice * ci.quantity * 100) / 100;
      if (ci.unitPrice !== currentPrice || ci.lineTotal !== currentLineTotal) {
        throw new Error(
          `Price for '${ci.name}' changed since it was added. Refresh the cart and preview the order again.`
        );
      }
    }
  }
  checkBudgetAllowed(effectiveUser, cart.total, false, effectiveBudget);
  return transactionCity;
}

export function previewOrder(
  userId: string = DEFAULT_DEMO_USER_ID,
  effectiveBudget?: number,
  activeCity?: string,
  sessionKey: string = userId
) {
  const user = store.getUser(userId);
  const cart = getCartSummary(userId, activeCity || undefined);
  const transactionCity = validateAllCartRestrictions(user, cart, effectiveBudget, activeCity);

  for (const previous of store.confirmations.values()) {
    if (previous.userId === userId) previous.used = true;
  }
  for (const [key, id] of store.sessionLastConfirmationId) {
    if (store.confirmations.get(id)?.userId === userId) store.sessionLastConfirmationId.delete(key);
  }
  const confirmationId = crypto.randomBytes(24).toString('base64url');
  const expiresAtMs = Date.now() + 5 * 60 * 1000;
  store.confirmations.set(confirmationId, {
    confirmationId,
    sessionKey,
    userId: user.id,
    digest: computeDigest(user, cart, transactionCity, effectiveBudget),
    effectiveBudget,
    expiresAtMs,
    used: false,
  });
  store.sessionLastConfirmationId.set(sessionKey, confirmationId);
  persistState();

  return {
    ...cart,
    ...(store.groupPlans.has(userId) ? { groupShares: calculateGroupShares(cart, store.groupPlans.get(userId)!) } : {}),
    transaction_city: transactionCity,
    delivery_address: user.city.toLowerCase() === transactionCity.toLowerCase() ? user.defaultAddress : null,
    confirmation_id: confirmationId,
    expires_at: new Date(expiresAtMs).toISOString(),
    needs_large_order_ack: cart.total > 2000,
  };
}

export function placeOrderWithConfirmation(params: {
  userId?: string;
  confirmationId: string;
  sessionKey?: string;
  acknowledgeLargeOrder?: boolean;
  effectiveBudget?: number;
  activeCity?: string;
  deliveryAddress?: string;
  paymentMethod?: string;
  notes?: string;
}): Order {
  const userId = params.userId || DEFAULT_DEMO_USER_ID;
  const user = store.getUser(userId);
  const cart = getCartSummary(userId, params.activeCity || cartCityFallback(userId));
  const rec = store.confirmations.get(params.confirmationId);
  const effectiveBudget = params.effectiveBudget ?? rec?.effectiveBudget;

  const transactionCity = validateAllCartRestrictions(
    user,
    cart,
    effectiveBudget,
    params.activeCity
  );
  if (cart.total > 2000 && !params.acknowledgeLargeOrder) {
    throw new Error('Orders above ₹2,000 require explicit large-order acknowledgement.');
  }

  const currentDigest = computeDigest(user, cart, transactionCity, effectiveBudget);
  if (
    !rec ||
    rec.userId !== user.id ||
    rec.sessionKey !== (params.sessionKey ?? userId) ||
    rec.used ||
    rec.expiresAtMs <= Date.now() ||
    rec.digest !== currentDigest
  ) {
    throw new Error('Invalid, expired, used, or outdated confirmation_id.');
  }

  const suppliedAddress = params.deliveryAddress?.trim();
  const resolvedAddress = suppliedAddress || (
    user.city.toLowerCase() === transactionCity.toLowerCase() ? user.defaultAddress : ''
  );
  if (!resolvedAddress) {
    throw new Error(`Please confirm or update your delivery address for ${transactionCity}.`);
  }
  validateDeliveryAddressForCity(
    resolvedAddress, transactionCity, getCities(), suppliedAddress ? undefined : user.city
  );

  // Consume single-use confirmation
  rec.used = true;

  const restaurant = getRestaurantById(cart.restaurantId!);
  const nowIso = new Date().toISOString();
  const orderId = `TG-${Math.floor(100000 + Math.random() * 900000)}`;
  const etaMin = restaurant
    ? Math.max(...cart.items.map((item) => {
        const dish = getMenuItemById(item.itemId)?.item;
        return computeEtaMinutes(restaurant, dish?.prepTimeMinutes ?? 0);
      }))
    : 30;

  const order: Order = {
    orderId,
    userId: user.id,
    createdAt: nowIso,
    updatedAtMs: Date.now(),
    status: 'PLACED',
    isDemoOrder: env.demoMode,
    items: cart.items.map((item) => ({ ...item })),
    restaurantId: cart.restaurantId!,
    restaurantName: cart.restaurantName!,
    subtotal: cart.subtotal,
    tax: 0,
    deliveryFee: 0,
    total: cart.total,
    ...(store.groupPlans.has(userId) ? { groupShares: calculateGroupShares(cart, store.groupPlans.get(userId)!) } : {}),
    deliveryAddress: resolvedAddress,
    paymentMethod: params.paymentMethod?.trim() || 'Demo UPI / Card',
    notes: params.notes?.trim() || undefined,
    estimatedDelivery: `${etaMin} min`,
    timeline: ACTIVE_FLOW.map((st, idx) => ({
      status: st,
      label: STATUS_LABELS[st],
      timestamp: idx === 0 ? nowIso : null,
      completed: idx === 0,
    })),
  };

  store.orders.unshift(order);
  clearCart(userId);
  persistState();
  return order;
}

export function placeOrder(params: {
  confirmed: boolean;
  userId?: string;
  acknowledgeLargeOrder?: boolean;
  deliveryAddress?: string;
  paymentMethod?: string;
  notes?: string;
}): Order {
  if (!params.confirmed) {
    throw new Error('Explicit user confirmation is required before placing an order.');
  }
  const userId = params.userId || DEFAULT_DEMO_USER_ID;
  const preview = previewOrder(userId);
  return placeOrderWithConfirmation({
    userId,
    confirmationId: preview.confirmation_id,
    acknowledgeLargeOrder: params.acknowledgeLargeOrder ?? true,
    deliveryAddress: params.deliveryAddress,
    paymentMethod: params.paymentMethod,
    notes: params.notes,
  });
}

export function getOrders(userId: string = DEFAULT_DEMO_USER_ID): Order[] {
  return store.orders.filter((o) => o.userId === userId);
}

export function getOrderHistory(userId: string, limit = 10) {
  return getOrders(userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map(order => ({
    order_id: order.orderId, restaurant: order.restaurantName, status: order.status,
    total: order.total, created_at: order.createdAt,
  }));
}

export function getOrderById(orderId: string, userId: string): Order | undefined {
  return store.orders.find(
    (o) =>
      o.orderId.toLowerCase() === orderId.toLowerCase() &&
      o.userId === userId
  );
}

export function cancelOrder(orderId: string, userId: string = DEFAULT_DEMO_USER_ID): Order {
  const order = getOrderById(orderId, userId);
  if (!order) {
    throw new Error(`Order '${orderId}' not found.`);
  }
  if (order.status !== 'PLACED' && order.status !== 'ACCEPTED') {
    throw new Error(`Too late to cancel order in status '${order.status}'.`);
  }
  order.status = 'CANCELLED';
  order.updatedAtMs = Date.now();
  order.timeline.push({
    status: 'CANCELLED',
    label: STATUS_LABELS.CANCELLED,
    timestamp: new Date().toISOString(),
    completed: true,
  });
  persistState();
  return order;
}

export function advanceOrderStatus(orderId: string, userId: string): Order {
  const order = getOrderById(orderId, userId);
  if (!order) {
    throw new Error(`Order '${orderId}' not found.`);
  }
  const currentIdx = ACTIVE_FLOW.indexOf(order.status);
  if (currentIdx === -1 || currentIdx >= ACTIVE_FLOW.length - 1) {
    return order;
  }

  const nextStatus = ACTIVE_FLOW[currentIdx + 1];
  order.status = nextStatus;
  order.updatedAtMs = Date.now();
  const nowIso = new Date().toISOString();

  order.timeline = order.timeline.map((step) => {
    const stepIdx = ACTIVE_FLOW.indexOf(step.status);
    if (stepIdx !== -1 && stepIdx <= currentIdx + 1) {
      return {
        ...step,
        completed: true,
        timestamp: step.timestamp || nowIso,
      };
    }
    return step;
  });

  persistState();
  return order;
}

export function tickOrderSimulator(ageMs: number = 20000): void {
  const now = Date.now();
  for (const order of store.orders) {
    const idx = ACTIVE_FLOW.indexOf(order.status);
    if (idx !== -1 && idx < ACTIVE_FLOW.length - 1 && now - order.updatedAtMs >= ageMs) {
      advanceOrderStatusRecord(order);
    }
  }
}

/** Trusted in-process simulator transition. Never call this from a request handler. */
function advanceOrderStatusRecord(order: Order): void {
  const currentIdx = ACTIVE_FLOW.indexOf(order.status);
  if (currentIdx === -1 || currentIdx >= ACTIVE_FLOW.length - 1) return;
  const nextStatus = ACTIVE_FLOW[currentIdx + 1];
  order.status = nextStatus;
  order.updatedAtMs = Date.now();
  const nowIso = new Date().toISOString();
  order.timeline = order.timeline.map((step) => {
    const stepIdx = ACTIVE_FLOW.indexOf(step.status);
    return stepIdx !== -1 && stepIdx <= currentIdx + 1
      ? { ...step, completed: true, timestamp: step.timestamp || nowIso }
      : step;
  });
  persistState();
}
