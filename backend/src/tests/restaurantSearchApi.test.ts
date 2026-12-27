import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import restaurantRoutes from '../routes/restaurants.js';
import { MENU_ITEMS, RESTAURANTS } from '../data/dataset.js';

test('restaurant search HTTP contract accepts empty and optional city searches', async () => {
  const app = express(); app.use('/api/restaurants', restaurantRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/restaurants`;
  try {
    for (const query of ['', '?q=', '?city=Bengaluru', '?city=all']) {
      const response = await fetch(base + query);
      assert.equal(response.status, 200, query || 'empty query');
      const body = await response.json() as { restaurants: Array<{ city: string }> };
      if (!query || query === '?q=' || query === '?city=all') assert.equal(body.restaurants.length, RESTAURANTS.length);
      if (query === '?city=Bengaluru') assert.ok(body.restaurants.every(r => r.city === 'Bengaluru'));
    }
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve())); server.closeAllConnections(); await closed;
  }
});

test('restaurant search rejects malformed and out-of-range HTTP filters consistently', async () => {
  const app = express(); app.use('/api/restaurants', restaurantRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/restaurants`;
  try {
    const invalidQueries = [
      '?city=Atlantis', '?cuisine=', '?cuisine=x&cuisine=y', '?dietary=omnivore',
      '?maxPrice=-1', '?maxPrice=NaN', '?maxPrice=', '?minRating=-0.1',
      '?minRating=5.1', '?minRating=NaN', '?openOnly=maybe',
      '?city=Hyderabad&cuisine=x&dietary=bad&maxPrice=-2&minRating=6',
    ];
    for (const query of invalidQueries) {
      const response = await fetch(base + query);
      assert.equal(response.status, 400, query);
      const body = await response.json() as { error?: string; details?: string };
      assert.equal(body.error, 'Invalid restaurant search');
      assert.equal(typeof body.details, 'string');
    }
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve())); server.closeAllConnections(); await closed;
  }
});

test('restaurant search accepts exact price and rating boundaries with combined valid filters', async () => {
  const app = express(); app.use('/api/restaurants', restaurantRoutes);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listener = app.listen(0, () => resolve(listener));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/restaurants`;
  try {
    const candidate = RESTAURANTS.find(r => MENU_ITEMS.some(d => d.restaurantId === r.id && d.available && d.vegType === 'veg'))!;
    const dishPrice = Math.min(...MENU_ITEMS.filter(d => d.restaurantId === candidate.id && d.available && d.vegType === 'veg').map(d => d.price));
    const query = new URLSearchParams({ city: candidate.city, cuisine: candidate.cuisine, dietary: 'veg', maxPrice: String(dishPrice), minRating: String(candidate.rating) });
    const response = await fetch(`${base}?${query}`);
    assert.equal(response.status, 200);
    const body = await response.json() as { restaurants: Array<{ id: string; city: string; cuisine: string; rating: number }> };
    assert.ok(body.restaurants.some(r => r.id === candidate.id));
    assert.ok(body.restaurants.every(r => r.city === candidate.city && r.cuisine.toLowerCase().includes(candidate.cuisine.toLowerCase()) && r.rating >= candidate.rating));
    const ratingBounds = await fetch(`${base}?minRating=0&city=all`);
    assert.equal(ratingBounds.status, 200);
    assert.equal((await ratingBounds.json() as { restaurants: unknown[] }).restaurants.length, RESTAURANTS.length);
    const maxRating = await fetch(`${base}?minRating=5&city=all`);
    assert.equal(maxRating.status, 200);
    const maxRows = (await maxRating.json() as { restaurants: Array<{ rating: number }> }).restaurants;
    assert.ok(maxRows.every(r => r.rating >= 5));
  } finally {
    const closed = new Promise<void>(resolve => server.close(() => resolve())); server.closeAllConnections(); await closed;
  }
});
