import { CartSummary, GroupPlan, GroupShare } from '../types/index.js';
import { persistState, store } from '../store/state.js';
import { getCartSummary } from './cartService.js';

export function calculateGroupShares(cart: CartSummary, plan: GroupPlan): GroupShare[] {
  const names = plan.participants.map(n => n.trim());
  if (names.length < 2 || names.length > 12 || names.some(n => !n || n.length > 40) ||
      new Set(names.map(n => n.toLowerCase())).size !== names.length || !cart.items.length) {
    throw new Error('Enter 2–12 unique participant names for a nonempty cart.');
  }
  const amounts = new Map(names.map(n => [n, 0]));
  if (Object.keys(plan.allocations).length !== cart.items.length) throw new Error('Allocate every cart item.');
  for (const item of cart.items) {
    const assigned = plan.allocations[item.cartItemId];
    if (!assigned || assigned.length !== item.quantity || assigned.some(n => !amounts.has(n))) {
      throw new Error('Assign every unit to a participant.');
    }
    const cents = Math.round(item.lineTotal * 100);
    assigned.forEach((name, i) => {
      const unit = Math.floor(cents / item.quantity) + (i < cents % item.quantity ? 1 : 0);
      amounts.set(name, amounts.get(name)! + unit);
    });
  }
  const extra = Math.round(cart.total * 100) - [...amounts.values()].reduce((a, b) => a + b, 0);
  names.forEach((name, i) => amounts.set(name, amounts.get(name)! + Math.floor(extra / names.length) + (i < extra % names.length ? 1 : 0)));
  return names.map(name => ({ name, amount: amounts.get(name)! / 100 }));
}

export function saveGroupPlan(userId: string, plan: GroupPlan): GroupShare[] {
  const shares = calculateGroupShares(getCartSummary(userId), plan);
  store.groupPlans.set(userId, plan);
  store.invalidateCartConfirmations(userId);
  persistState();
  return shares;
}

export function removeGroupPlan(userId: string): void {
  store.groupPlans.delete(userId);
  store.invalidateCartConfirmations(userId);
  persistState();
}
