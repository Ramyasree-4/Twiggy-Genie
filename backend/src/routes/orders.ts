import { Router } from 'express';
import { z } from 'zod';
import { authenticatedSessionKey, verifyBearerToken } from '../services/authService.js';
import {
  advanceOrderStatus,
  cancelOrder,
  getOrderById,
  getOrders,
  placeOrderWithConfirmation,
  previewOrder,
  resolveAuthenticatedCheckoutKey,
} from '../services/orderService.js';

const router = Router();

const placeOrderSchema = z.object({
  confirmed: z.boolean(),
  confirmationId: z.string().min(1).optional(),
  confirmation_id: z.string().min(1).optional(),
  acknowledgeLargeOrder: z.boolean().optional(),
  deliveryAddress: z.string().min(3).max(300).optional(),
  paymentMethod: z.string().min(2).max(100).optional(),
  notes: z.string().max(300).optional(),
});

router.get('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  res.json({ orders: getOrders(userId) });
});

router.post('/preview', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  try {
    res.json(previewOrder(userId, undefined, undefined, authenticatedSessionKey(userId, req.headers.authorization)));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Preview failed' });
  }
});

router.get('/:orderId', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const order = getOrderById(req.params.orderId, userId);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  res.json({ order });
});

router.post('/', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  const parsed = placeOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const confirmationId = parsed.data.confirmationId || parsed.data.confirmation_id;
    if (!parsed.data.confirmed) {
      throw new Error('Explicit user confirmation is required before placing an order.');
    }
    if (!confirmationId) {
      throw new Error('A valid confirmation_id from preview_order is required.');
    }
    const order = placeOrderWithConfirmation({
      userId,
      confirmationId,
      sessionKey: resolveAuthenticatedCheckoutKey(userId, authenticatedSessionKey(userId, req.headers.authorization), confirmationId),
      acknowledgeLargeOrder: parsed.data.acknowledgeLargeOrder,
      deliveryAddress: parsed.data.deliveryAddress,
      paymentMethod: parsed.data.paymentMethod,
      notes: parsed.data.notes,
    });
    res.status(201).json({ order });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Order failed' });
  }
});

router.post('/:orderId/advance', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  try {
    const order = advanceOrderStatus(req.params.orderId, userId);
    res.json({ order });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Order not found' });
  }
});

router.post('/:orderId/cancel', (req, res) => {
  const userId = verifyBearerToken(req.headers.authorization);
  try {
    const order = cancelOrder(req.params.orderId, userId);
    res.json({ order });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cancel failed' });
  }
});

export default router;
