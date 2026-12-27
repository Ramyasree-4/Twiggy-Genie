import { Router } from 'express';
import { z } from 'zod';
import { verifyBearerToken } from '../services/authService.js';
import { calculateGroupShares, removeGroupPlan, saveGroupPlan } from '../services/groupOrderService.js';
import { store } from '../store/state.js';
import {
  addToCart,
  clearCart,
  getCartSummary,
  removeCartItem,
  updateCartItemQuantity,
} from '../services/cartService.js';

const router = Router();

const addItemSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.number().int().min(1).max(50).optional(),
  replaceCart: z.boolean().optional(),
  allowOverBudget: z.boolean().optional(),
  activeCity: z.string().optional(),
  effectiveBudget: z.number().positive().optional(),
  customizations: z
    .object({
      size: z.string().optional(),
      spiceLevel: z.string().optional(),
      addOns: z.array(z.string()).optional(),
      notes: z.string().max(300).optional(),
    })
    .optional(),
});

router.get('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  res.json(getCartSummary(userId));
});

router.get('/group', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const plan = store.groupPlans.get(userId) ?? null;
  res.json({ plan, shares: plan ? calculateGroupShares(getCartSummary(userId), plan) : [] });
});

router.put('/group', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const parsed = z.object({ participants: z.array(z.string().trim().min(1).max(40)).min(2).max(12),
    allocations: z.record(z.string(), z.array(z.string())) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid group plan.' }); return; }
  try { res.json({ plan: parsed.data, shares: saveGroupPlan(userId, parsed.data) }); }
  catch (err) { res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid group plan.' }); }
});

router.delete('/group', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  removeGroupPlan(userId);
  res.json({ plan: null, shares: [] });
});

router.post('/items', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const parsed = addItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const cart = addToCart(parsed.data, userId);
    res.status(201).json(cart);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to add item';
    const status =
      message.includes('One restaurant per cart') || message.includes('currently has items from')
        ? 409
        : 400;
    res.status(status).json({ error: message });
  }
});

router.patch('/items/:cartItemId', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const parsed = z.object({
    quantity: z.number().int(),
    confirmLargeQuantity: z.boolean().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Quantity must be an integer' });
    return;
  }
  try {
    const cart = updateCartItemQuantity(
      req.params.cartItemId,
      parsed.data.quantity,
      userId,
      false,
      parsed.data.confirmLargeQuantity
    );
    res.json(cart);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cart update failed';
    res.status(message.includes('not found') ? 404 : 400).json({ error: message });
  }
});

router.delete('/items/:cartItemId', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  try {
    const cart = removeCartItem(req.params.cartItemId, userId);
    res.json(cart);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
  }
});

router.delete('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  res.json(clearCart(userId));
});

export default router;
