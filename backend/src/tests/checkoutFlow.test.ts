import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import authRoutes from '../routes/auth.js';
import cartRoutes from '../routes/cart.js';
import ordersRoutes from '../routes/orders.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';

test('Authenticated cart-to-checkout API requires preview confirmation and supports order tracking', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', authRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (
      err.message === 'Missing Authorization header' ||
      err.message === 'Invalid Bearer token' ||
      err.message === 'Unknown user token'
    ) {
      res.status(401).json({ error: 'Unauthorized: invalid or expired bearer token.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const request = (path: string, init: RequestInit = {}, token?: string) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });

  try {
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const signup = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Checkout Test',
        email: `checkout-${unique}@example.test`,
        password: 'StrongPass!123',
        city: 'Hyderabad',
        defaultAddress: 'Madhapur, Hyderabad',
        diet: 'veg',
        allergens: [],
        budget: 10000,
      }),
    });
    assert.equal(signup.status, 201);

    const login = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: `checkout-${unique}@example.test`,
        password: 'StrongPass!123',
      }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json() as { token: string };

    const restaurant = RESTAURANTS.find((item) => item.city === 'Hyderabad' && item.isOpen);
    assert.ok(restaurant);
    const dish = MENU_ITEMS.find((item) =>
      item.restaurantId === restaurant.id && item.vegType === 'veg' && item.available
    );
    assert.ok(dish);

    const addResponse = await request('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ itemId: dish.id, quantity: 1, activeCity: 'Hyderabad' }),
    }, token);
    assert.equal(addResponse.status, 201);

    const cartResponse = await request('/cart', {}, token);
    const initialCart = await cartResponse.json() as {
      items: Array<{ cartItemId: string; itemId: string; quantity: number; unitPrice: number; lineTotal: number }>;
      restaurantId: string;
      subtotal: number;
      total: number;
    };
    assert.equal(initialCart.items[0].itemId, dish.id);
    assert.equal(initialCart.restaurantId, restaurant.id);

    const otherRestaurant = RESTAURANTS.find((item) =>
      item.city === 'Hyderabad' && item.isOpen && item.id !== restaurant.id
    );
    assert.ok(otherRestaurant);
    const otherDish = MENU_ITEMS.find((item) =>
      item.restaurantId === otherRestaurant.id && item.vegType === 'veg' && item.available
    );
    assert.ok(otherDish);
    const mixedRestaurantAdd = await request('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ itemId: otherDish.id, quantity: 1, activeCity: 'Hyderabad' }),
    }, token);
    assert.equal(mixedRestaurantAdd.status, 409);

    const cartItemId = initialCart.items[0].cartItemId;
    const updateResponse = await request(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: 2 }),
    }, token);
    assert.equal(updateResponse.status, 200);
    const updatedCart = await updateResponse.json() as {
      items: Array<{ quantity: number; lineTotal: number }>;
      subtotal: number;
    };
    assert.equal(updatedCart.items[0].quantity, 2);
    assert.equal(updatedCart.items[0].lineTotal, dish.price * 2);
    assert.equal(updatedCart.subtotal, dish.price * 2);

    const largeQuantityWithoutAck = await request(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: 11 }),
    }, token);
    assert.equal(largeQuantityWithoutAck.status, 400);
    const largeQuantityWithAck = await request(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: 11, confirmLargeQuantity: true }),
    }, token);
    assert.equal(largeQuantityWithAck.status, 200);
    const restoreQuantity = await request(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: 2 }),
    }, token);
    assert.equal(restoreQuantity.status, 200);

    const removeResponse = await request(`/cart/items/${encodeURIComponent(cartItemId)}`, {
      method: 'DELETE',
    }, token);
    assert.equal(removeResponse.status, 200);
    assert.deepEqual((await removeResponse.json() as { items: unknown[] }).items, []);

    const reAddResponse = await request('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ itemId: dish.id, quantity: 1, activeCity: 'Hyderabad' }),
    }, token);
    assert.equal(reAddResponse.status, 201);

    const previewResponse = await request('/orders/preview', { method: 'POST' }, token);
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json() as {
      confirmation_id: string;
      expires_at: string;
      restaurantName: string;
      items: Array<{ itemId: string; quantity: number }>;
      subtotal: number;
      deliveryFee: number;
      total: number;
    };
    assert.ok(preview.confirmation_id);
    assert.ok(Date.parse(preview.expires_at) > Date.now());
    assert.equal(preview.restaurantName, restaurant.name);
    assert.deepEqual(preview.items.map((item) => [item.itemId, item.quantity]), [[dish.id, 1]]);
    assert.equal(preview.total, preview.subtotal + preview.deliveryFee);

    const beforeConfirmation = await request('/orders', {}, token);
    assert.deepEqual((await beforeConfirmation.json() as { orders: unknown[] }).orders, []);
    const unconfirmed = await request('/orders', {
      method: 'POST',
      body: JSON.stringify({
        confirmed: false,
        confirmationId: preview.confirmation_id,
        deliveryAddress: 'Madhapur, Hyderabad',
      }),
    }, token);
    assert.equal(unconfirmed.status, 400);

    const placedResponse = await request('/orders', {
      method: 'POST',
      body: JSON.stringify({
        confirmed: true,
        confirmationId: preview.confirmation_id,
        deliveryAddress: 'Madhapur, Hyderabad',
        paymentMethod: 'Cash on Delivery (Demo)',
      }),
    }, token);
    assert.equal(placedResponse.status, 201);
    const placed = await placedResponse.json() as {
      order: { orderId: string; status: string; deliveryAddress: string; items: Array<{ itemId: string }> };
    };
    assert.equal(placed.order.status, 'PLACED');
    assert.equal(placed.order.deliveryAddress, 'Madhapur, Hyderabad');
    assert.deepEqual(placed.order.items.map((item) => item.itemId), [dish.id]);

    const emptyAfterPlacement = await request('/cart', {}, token);
    assert.deepEqual((await emptyAfterPlacement.json() as { items: unknown[] }).items, []);
    const trackedResponse = await request(`/orders/${encodeURIComponent(placed.order.orderId)}`, {}, token);
    assert.equal(trackedResponse.status, 200);
    assert.equal((await trackedResponse.json() as { order: { orderId: string } }).order.orderId, placed.order.orderId);

    const advancedResponse = await request(`/orders/${encodeURIComponent(placed.order.orderId)}/advance`, {
      method: 'POST',
    }, token);
    assert.equal(advancedResponse.status, 200);
    assert.equal((await advancedResponse.json() as { order: { status: string } }).order.status, 'ACCEPTED');
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
