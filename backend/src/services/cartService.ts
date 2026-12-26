import crypto from 'crypto';
import { DEFAULT_DEMO_USER_ID, persistState, store } from '../store/state.js';
import { CartCustomization, CartItem, CartSummary } from '../types/index.js';
import { checkBudgetAllowed, checkDishAllowed, validateQuantity } from './guardrailService.js';
import { getMenuItemById, getRestaurantById } from './restaurantService.js';

export class CartRestaurantConflictError extends Error {}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getCartSummary(
  userId: string = DEFAULT_DEMO_USER_ID,
  activeCity?: string
): CartSummary {
  const items = store.carts.get(userId) ?? [];
  if (items.length === 0) {
    return {
      items: [],
      restaurantId: null,
      restaurantName: null,
      restaurantCity: null,
      itemCount: 0,
      subtotal: 0,
      tax: 0,
      deliveryFee: 0,
      total: 0,
    };
  }

  const restaurantId = items[0].restaurantId;
  const restaurantName = items[0].restaurantName;
  const restaurantCity = getRestaurantById(restaurantId)?.city ?? null;
  const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    items,
    restaurantId,
    restaurantName,
    restaurantCity,
    itemCount,
    subtotal,
    tax: 0,
    deliveryFee: 0,
    total: subtotal,
  };
}

export function addToCart(
  params: {
    itemId: string;
    quantity?: number;
    customizations?: CartCustomization;
    replaceCart?: boolean;
    allowOverBudget?: boolean;
    confirmLargeQuantity?: boolean;
    effectiveBudget?: number;
    activeCity?: string;
  },
  userId: string = DEFAULT_DEMO_USER_ID
): CartSummary {
  const found = getMenuItemById(params.itemId);
  if (!found) {
    throw new Error(`Menu item '${params.itemId}' not found.`);
  }
  const { item, restaurant } = found;
  const baseUser = store.getUser(userId);
  const effectiveCity = params.activeCity?.trim() || baseUser.city;
  const user = { ...baseUser, city: effectiveCity };

  // Enforce M5 code-level dietary, allergen, city, and open-restaurant guardrails before modifying cart
  checkDishAllowed(user, item, restaurant);

  if (!item.available) {
    throw new Error(`${item.name} is currently unavailable.`);
  }

  const quantity = validateQuantity(params.quantity ?? 1, Boolean(params.confirmLargeQuantity));
  const currentCart = store.getUserCart(userId);

  if (quantity === 0) {
    store.setUserCart(
      userId,
      currentCart.filter((c) => c.itemId !== item.id)
    );
    return getCartSummary(userId, effectiveCity);
  }

  const customizations = params.customizations ?? {};
  const differentRestaurant = currentCart.length > 0 && currentCart[0].restaurantId !== restaurant.id;

  if (differentRestaurant && !params.replaceCart) {
    const oldCity = getRestaurantById(currentCart[0].restaurantId)?.city;
    if (oldCity && oldCity.toLowerCase() !== restaurant.city.toLowerCase()) {
      throw new CartRestaurantConflictError(
        `Your cart currently has items from ${currentCart[0].restaurantName} (${oldCity}). Clear and replace your cart to order from ${restaurant.name} (${restaurant.city}).`
      );
    }
    throw new CartRestaurantConflictError(
      `One restaurant per cart: your cart currently has items from ${currentCart[0].restaurantName}.`
    );
  }

  const isReplacing = Boolean(params.replaceCart && currentCart.length > 0);
  const baseCart = isReplacing ? [] : currentCart;
  const unitPrice = round2(item.price);
  const customKey = JSON.stringify({ notes: customizations.notes || '' });

  const existing = baseCart.find(
    (c) => c.itemId === item.id && JSON.stringify({ notes: c.customizations.notes || '' }) === customKey
  );

  // Compute projected total BEFORE mutating cart
  const existingTotal = baseCart.reduce((sum, c) => sum + c.lineTotal, 0);
  const addedCost = round2(unitPrice * quantity);
  const projectedTotal = round2(existingTotal + addedCost);
  checkBudgetAllowed(user, projectedTotal, Boolean(params.allowOverBudget), params.effectiveBudget);

  // Mutate only after all checks pass
  if (isReplacing) {
    store.setUserCart(userId, []);
  }
  const activeCart = store.getUserCart(userId);

  if (existing && !isReplacing) {
    const newQty = validateQuantity(existing.quantity + quantity, Boolean(params.confirmLargeQuantity));
    existing.quantity = newQty;
    existing.lineTotal = round2(existing.unitPrice * existing.quantity);
  } else {
    const newItem: CartItem = {
      cartItemId: `ci-${crypto.randomUUID().slice(0, 8)}`,
      itemId: item.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      name: item.name,
      image: item.image,
      unitPrice,
      quantity,
      dietary: item.dietary,
      customizations,
      lineTotal: addedCost,
    };
    activeCart.push(newItem);
  }

  store.invalidateCartDerivedState(userId);
  persistState();
  return getCartSummary(userId, effectiveCity);
}

export function setDishQuantity(
  itemId: string,
  quantity: number,
  userId: string = DEFAULT_DEMO_USER_ID,
  allowOverBudget: boolean = false,
  confirmLargeQuantity: boolean = false,
  effectiveBudget?: number,
  activeCity?: string,
  replaceCart: boolean = false
): CartSummary {
  const validQty = validateQuantity(quantity, confirmLargeQuantity);
  let cart = store.getUserCart(userId);
  if (validQty === 0) {
    store.setUserCart(
      userId,
      cart.filter((c) => c.itemId !== itemId)
    );
    return getCartSummary(userId);
  }

  const found = getMenuItemById(itemId);
  if (!found) throw new Error(`Unknown dish '${itemId}'`);
  const baseUser = store.getUser(userId);
  const user = activeCity ? { ...baseUser, city: activeCity } : baseUser;

  // Enforce dietary/allergen/city/open checks before modifying cart
  checkDishAllowed(user, found.item, found.restaurant);

  const replacing = replaceCart && cart.length > 0;
  if (cart.length > 0 && cart[0].restaurantId !== found.restaurant.id) {
    const oldRest = getRestaurantById(cart[0].restaurantId);
    const oldCity = oldRest?.city;
    if (replaceCart) {
      // The replacement is committed after all validation succeeds.
    } else if (oldCity && oldCity.toLowerCase() !== found.restaurant.city.toLowerCase()) {
      throw new CartRestaurantConflictError(
        `Your cart currently has items from ${cart[0].restaurantName} (${oldCity}). Would you like to clear and replace your cart to order from ${found.restaurant.name} (${found.restaurant.city})?`
      );
    } else {
      throw new CartRestaurantConflictError(`One restaurant per cart: your cart currently has items from ${cart[0].restaurantName}.`);
    }
  }

  if (replacing) cart = [];

  const unitPrice = round2(found.item.price);
  const otherItemsTotal = cart
    .filter((c) => c.itemId !== itemId)
    .reduce((sum, c) => sum + c.lineTotal, 0);
  const projectedTotal = round2(otherItemsTotal + unitPrice * validQty);

  // Enforce budget BEFORE modifying cart
  checkBudgetAllowed(user, projectedTotal, allowOverBudget, effectiveBudget);

  const existing = cart.find((c) => c.itemId === itemId);
  if (existing) {
    existing.quantity = validQty;
    existing.lineTotal = round2(existing.unitPrice * validQty);
  } else {
    const rest = getRestaurantById(found.restaurant.id)!;
    cart.push({
      cartItemId: `ci-${crypto.randomUUID().slice(0, 8)}`,
      itemId: found.item.id,
      restaurantId: rest.id,
      restaurantName: rest.name,
      name: found.item.name,
      image: found.item.image,
      unitPrice,
      quantity: validQty,
      dietary: found.item.dietary,
      customizations: {},
      lineTotal: round2(unitPrice * validQty),
    });
  }
  if (replacing) store.setUserCart(userId, cart);
  store.invalidateCartDerivedState(userId);
  persistState();
  return getCartSummary(userId, activeCity);
}

export function updateCartItemQuantity(
  cartItemId: string,
  quantity: number,
  userId: string = DEFAULT_DEMO_USER_ID,
  allowOverBudget: boolean = false,
  confirmLargeQuantity: boolean = false
): CartSummary {
  const validQty = validateQuantity(quantity, confirmLargeQuantity);
  const cart = store.getUserCart(userId);
  const index = cart.findIndex((c) => c.cartItemId === cartItemId);
  if (index === -1) {
    throw new Error(`Cart item '${cartItemId}' not found.`);
  }
  if (validQty === 0) {
    cart.splice(index, 1);
    store.invalidateCartDerivedState(userId);
    persistState();
    return getCartSummary(userId);
  }

  const user = store.getUser(userId);
  const target = cart[index];
  const found = getMenuItemById(target.itemId);
  if (found) {
    checkDishAllowed(user, found.item, found.restaurant);
  }

  const otherTotal = cart
    .filter((_, i) => i !== index)
    .reduce((sum, c) => sum + c.lineTotal, 0);
  const projectedTotal = round2(otherTotal + target.unitPrice * validQty);

  checkBudgetAllowed(user, projectedTotal, allowOverBudget);

  cart[index].quantity = validQty;
  cart[index].lineTotal = round2(cart[index].unitPrice * validQty);
  store.invalidateCartDerivedState(userId);
  persistState();
  return getCartSummary(userId);
}

export function removeCartItem(
  cartItemId: string,
  userId: string = DEFAULT_DEMO_USER_ID
): CartSummary {
  const cart = store.getUserCart(userId);
  const index = cart.findIndex((c) => c.cartItemId === cartItemId);
  if (index === -1) {
    throw new Error(`Cart item '${cartItemId}' not found.`);
  }
  cart.splice(index, 1);
  store.invalidateCartDerivedState(userId);
  persistState();
  return getCartSummary(userId);
}

export function clearCart(userId: string = DEFAULT_DEMO_USER_ID): CartSummary {
  store.setUserCart(userId, []);
  return getCartSummary(userId);
}
