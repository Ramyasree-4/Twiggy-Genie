import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import assistantRoutes from '../routes/assistant.js';
import authRoutes from '../routes/auth.js';
import cartRoutes from '../routes/cart.js';
import ordersRoutes from '../routes/orders.js';
import userRoutes from '../routes/user.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';
import { store } from '../store/state.js';
import { advanceOrderStatus, getOrderById, tickOrderSimulator } from '../services/orderService.js';

test('Authentication routes establish, isolate, protect, and revoke real user sessions', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', authRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api/assistant', assistantRoutes);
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
    const signupPayload = (name: string, suffix: string) => ({
      name,
      email: `auth-${unique}-${suffix}@example.test`,
      password: 'StrongPass!123',
      city: 'Bengaluru',
      defaultAddress: 'Indiranagar, Bengaluru',
      diet: 'veg',
      allergens: [],
      budget: 5000,
    });

    const guestRoutes = [
      ['/user', { method: 'GET' }],
      ['/user', { method: 'PATCH', body: JSON.stringify({ name: 'Unauthorized Edit' }) }],
      ['/user/favorites/R010', { method: 'POST' }],
      ['/cart', { method: 'GET' }],
      ['/cart/items', { method: 'POST', body: JSON.stringify({ itemId: 'D0001' }) }],
      ['/orders', { method: 'GET' }],
      ['/orders/preview', { method: 'POST', body: '{}' }],
      ['/assistant/command', { method: 'POST', body: JSON.stringify({ command: 'Show my cart' }) }],
    ] as const;
    for (const [path, init] of guestRoutes) {
      const response = await request(path, init);
      assert.equal(response.status, 401, `Expected unauthenticated ${init.method} ${path} to be protected`);
    }

    const signupAResponse = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(signupPayload('Account Alice', 'a')),
    });
    assert.equal(signupAResponse.status, 201);
    const signupA = await signupAResponse.json() as {
      user: { id: string; name: string; email: string; phone: string };
    };
    assert.equal(signupA.user.name, 'Account Alice');
    assert.equal(signupA.user.phone, '');
    assert.equal('passwordHash' in signupA.user, false);
    assert.equal('token' in signupA, false, 'Signup creates an account but does not sign the user in');
    const signupProfileResponse = await request('/user');
    assert.equal(signupProfileResponse.status, 401, 'A new account must sign in before accessing private data');

    const shortPassword = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ ...signupPayload('Short Password', 'short'), password: '1234' }),
    });
    assert.equal(shortPassword.status, 400);

    const wrongPassword = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: signupA.user.email, password: 'Incorrect!123' }),
    });
    assert.equal(wrongPassword.status, 401);

    const validLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: signupA.user.email, password: 'StrongPass!123' }),
    });
    assert.equal(validLogin.status, 200);
    const loginA = await validLogin.json() as { user: { id: string }; token: string };
    assert.equal(loginA.user.id, signupA.user.id);
    const secondAliceLoginResponse = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: signupA.user.email, password: 'StrongPass!123' }),
    });
    assert.equal(secondAliceLoginResponse.status, 200);
    const secondAliceLogin = await secondAliceLoginResponse.json() as { token: string };
    assert.notEqual(loginA.token, secondAliceLogin.token, 'Each login must create a distinct revocable session token');

    const selectedRestaurant = RESTAURANTS.find((restaurant) =>
      restaurant.city === 'Bengaluru' && restaurant.isOpen
    );
    assert.ok(selectedRestaurant, 'Expected an open Bengaluru restaurant in the dataset');
    const selectedDish = MENU_ITEMS.find((dish) =>
      dish.restaurantId === selectedRestaurant.id && dish.vegType === 'veg' && dish.available
    );
    assert.ok(selectedDish, 'Expected an available vegetarian dish at the selected restaurant');

    const addToAliceCart = await request('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ itemId: selectedDish.id, quantity: 1, activeCity: 'Bengaluru' }),
    }, loginA.token);
    assert.equal(addToAliceCart.status, 201);

    const signupBResponse = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(signupPayload('Account Bob', 'b')),
    });
    assert.equal(signupBResponse.status, 201);
    const signupB = await signupBResponse.json() as {
      user: { id: string; name: string };
    };
    assert.equal('token' in signupB, false);
    const validBobLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: `auth-${unique}-b@example.test`, password: 'StrongPass!123' }),
    });
    assert.equal(validBobLogin.status, 200);
    const loginB = await validBobLogin.json() as { user: { id: string }; token: string };
    assert.equal(loginB.user.id, signupB.user.id);

    const aliceProfileResponse = await request('/user', {}, loginA.token);
    const aliceProfile = await aliceProfileResponse.json() as { user: { id: string; name: string } };
    assert.equal(aliceProfile.user.id, signupA.user.id);
    assert.equal(aliceProfile.user.name, 'Account Alice');

    const bobProfileResponse = await request('/user', {}, loginB.token);
    const bobProfile = await bobProfileResponse.json() as { user: { id: string; name: string } };
    assert.equal(bobProfile.user.id, signupB.user.id);
    assert.equal(bobProfile.user.name, 'Account Bob');

    const duplicateEmail = await request('/user', {
      method: 'PATCH',
      body: JSON.stringify({ email: signupA.user.email.toUpperCase() }),
    }, loginB.token);
    assert.equal(duplicateEmail.status, 409);

    const unsupportedProfileCity = await request('/user', {
      method: 'PATCH',
      body: JSON.stringify({ city: 'Atlantis' }),
    }, loginA.token);
    assert.equal(unsupportedProfileCity.status, 400);

    const normalizedProfileCity = await request('/user', {
      method: 'PATCH',
      body: JSON.stringify({ city: 'hyderabad' }),
    }, loginA.token);
    assert.equal(normalizedProfileCity.status, 200);
    const updatedProfile = await normalizedProfileCity.json() as { user: { city: string } };
    assert.equal(updatedProfile.user.city, 'Hyderabad');

    const favoriteResponse = await request('/user/favorites/R010', { method: 'POST' }, loginA.token);
    assert.equal(favoriteResponse.status, 200);
    store.load();
    const persistedProfileResponse = await request('/user', {}, loginA.token);
    const persistedProfile = await persistedProfileResponse.json() as {
      user: { city: string; favoriteRestaurantIds: string[] };
    };
    assert.equal(persistedProfile.user.city, 'Hyderabad');
    assert.deepEqual(persistedProfile.user.favoriteRestaurantIds, ['R010']);
    assert.throws(() => store.getUser('missing-user'), /not found/i);

    const aliceCartResponse = await request('/cart', {}, loginA.token);
    const aliceCart = await aliceCartResponse.json() as { items: Array<{ itemId: string; cartItemId: string }> };
    assert.equal(aliceCart.items.length, 1);
    assert.equal(aliceCart.items[0].itemId, selectedDish.id);

    const bobCartResponse = await request('/cart', {}, loginB.token);
    const bobCart = await bobCartResponse.json() as { items: Array<{ itemId: string }> };
    assert.deepEqual(bobCart.items, [], 'New user must not inherit another user cart');

    const aliceCartItemId = aliceCart.items[0].itemId;
    const aliceCartItemKey = aliceCart.items[0].cartItemId;
    const bobUpdateAliceItem = await request(`/cart/items/${aliceCartItemKey}`, {
      method: 'PATCH', body: JSON.stringify({ quantity: 4 }),
    }, loginB.token);
    assert.equal(bobUpdateAliceItem.status, 404, 'Bob cannot update Alice cart items by ID');
    const bobRemoveAliceItem = await request(`/cart/items/${aliceCartItemKey}`, {
      method: 'DELETE',
    }, loginB.token);
    assert.equal(bobRemoveAliceItem.status, 404, 'Bob cannot remove Alice cart items by ID');
    const bobClearCart = await request('/cart', { method: 'DELETE' }, loginB.token);
    assert.equal(bobClearCart.status, 200, 'Bob can clear only his own cart');
    const aliceCartAfterBobMutations = await (await request('/cart', {}, loginA.token)).json() as { items: Array<{ itemId: string }> };
    assert.equal(aliceCartAfterBobMutations.items.length, 1);
    assert.equal(aliceCartAfterBobMutations.items[0].itemId, aliceCartItemId);

    const restoreAliceCity = await request('/user', {
      method: 'PATCH', body: JSON.stringify({ city: 'Bengaluru' }),
    }, loginA.token);
    assert.equal(restoreAliceCity.status, 200);
    const alicePreviewResponse = await request('/orders/preview', { method: 'POST', body: '{}' }, loginA.token);
    assert.equal(alicePreviewResponse.status, 200);
    const alicePreview = await alicePreviewResponse.json() as { confirmation_id: string };
    const aliceOrderResponse = await request('/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmed: true, confirmationId: alicePreview.confirmation_id }),
    }, loginA.token);
    assert.equal(aliceOrderResponse.status, 201);
    const aliceOrder = (await aliceOrderResponse.json() as { order: { orderId: string; status: string } }).order;
    assert.equal(aliceOrder.status, 'PLACED');
    assert.equal(getOrderById.length, 2, 'Order lookup requires an explicit authenticated user ID');
    assert.equal(advanceOrderStatus.length, 2, 'User-facing status advance requires an explicit user ID');

    const bobOrders = await request('/orders', {}, loginB.token);
    assert.deepEqual((await bobOrders.json() as { orders: unknown[] }).orders, []);
    const bobViewAliceOrder = await request(`/orders/${aliceOrder.orderId}`, {}, loginB.token);
    assert.equal(bobViewAliceOrder.status, 404, 'Bob cannot view or track Alice order');
    const bobCancelAliceOrder = await request(`/orders/${aliceOrder.orderId}/cancel`, { method: 'POST', body: '{}' }, loginB.token);
    assert.equal(bobCancelAliceOrder.status, 400, 'Bob cannot cancel Alice order');
    const bobAdvanceAliceOrder = await request(`/orders/${aliceOrder.orderId}/advance`, { method: 'POST', body: '{}' }, loginB.token);
    assert.equal(bobAdvanceAliceOrder.status, 404, 'Bob cannot advance Alice order');
    const aliceOrderAfterBobMutations = await request(`/orders/${aliceOrder.orderId}`, {}, loginA.token);
    assert.equal((await aliceOrderAfterBobMutations.json() as { order: { status: string } }).order.status, 'PLACED');

    const aliceOrderRecord = getOrderById(aliceOrder.orderId, signupA.user.id);
    assert.ok(aliceOrderRecord);
    aliceOrderRecord.updatedAtMs = Date.now() - 60_000;
    tickOrderSimulator(20_000);
    assert.equal(getOrderById(aliceOrder.orderId, signupA.user.id)?.status, 'ACCEPTED',
      'Trusted simulator still advances orders without an unscoped user-facing operation');

    const logoutResponse = await request('/auth/logout', { method: 'POST' }, loginA.token);
    assert.equal(logoutResponse.status, 204);
    const revokedProfileResponse = await request('/user', {}, loginA.token);
    assert.equal(revokedProfileResponse.status, 401, 'Logout must revoke the server-side bearer token');
    const revokedCartResponse = await request('/cart', {}, loginA.token);
    assert.equal(revokedCartResponse.status, 401);

    const secondSessionStillWorks = await request('/user', {}, secondAliceLogin.token);
    assert.equal(secondSessionStillWorks.status, 200, 'Revoking one login must not revoke another session');
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  }
});
