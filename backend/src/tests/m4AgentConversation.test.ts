import assert from 'node:assert/strict';
import test from 'node:test';
import { createEvalUser } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { getCartSummary } from '../services/cartService.js';

test('M4 multi-turn flow clarifies ambiguity, edits quantity, removes one, replaces and previews real cart', async () => {
  const alice = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 }).user;
  const bob = createEvalUser({ city: 'Hyderabad', diet: 'veg', allergens: [], budget: 2000 }).user;
  const session = `m4-flow-${alice.id}`;
  const ask = (text: string) => executeNaturalLanguageCommand(text, 'demo', alice.id, session);

  const discovery = await ask('Find vegetarian restaurants in Hyderabad.');
  assert.deepEqual(discovery.toolTraces.map(t => t.tool), ['search_restaurants']);
  assert.match(discovery.reply, /Royal Corner 4/);
  const menu = await ask('Show the menu for Royal Corner 4.');
  assert.deepEqual(menu.toolTraces.map(t => t.tool), ['get_menu']);
  assert.match(menu.reply, /Paneer Biryani/);

  const ambiguous = await ask('Add paneer biryani to my cart.');
  assert.equal(ambiguous.askedClarifyingQuestion, true);
  assert.match(ambiguous.reply, /More than one.*paneer biryani/i);
  assert.equal(getCartSummary(alice.id).itemCount, 0);
  const selected = await ask('Add D0079 to my cart.');
  assert.deepEqual(selected.toolTraces.map(t => t.tool), ['add_to_cart']);
  assert.deepEqual(getCartSummary(alice.id).items.map(i => [i.itemId, i.quantity, i.unitPrice]), [['D0079', 1, 286]]);
  const two = await ask('Make it two.');
  assert.equal(two.cart.items[0].quantity, 2);
  const one = await ask('Actually remove one.');
  assert.equal(one.cart.items.length, 1);
  assert.equal(one.cart.items[0].quantity, 1);
  assert.equal(one.cart.total, 286);

  const replaced = await ask('Replace it with a less spicy paneer dish.');
  assert.deepEqual(replaced.toolTraces.map(t => t.tool), ['add_to_cart', 'add_to_cart']);
  assert.equal(replaced.cart.items.length, 1);
  assert.equal(replaced.cart.items[0].itemId, 'D0076');
  assert.equal(replaced.cart.items[0].quantity, 1);
  assert.equal(replaced.cart.items[0].unitPrice, 343);
  assert.equal(getCartSummary(bob.id).items.length, 0);

  const shown = await ask('Show my cart.');
  assert.deepEqual(shown.toolTraces.map(t => t.tool), ['view_cart']);
  assert.match(shown.reply, /Paneer Biryani/);
  assert.match(shown.reply, /₹343/);
  const preview = await ask('Preview my order.');
  assert.deepEqual(preview.toolTraces.map(t => t.tool), ['preview_order']);
  assert.ok(preview.confirmationId);
  assert.equal(preview.cart.total, 343);
  assert.equal(getCartSummary(alice.id).items[0].itemId, 'D0076');
});

test('M4 empty and unrelated requests do not mutate a user cart or claim a successful tool call', async () => {
  const user = createEvalUser({ city: 'Bengaluru', diet: 'veg', allergens: [], budget: 2000 }).user;
  const empty = await executeNaturalLanguageCommand('', 'demo', user.id, `empty-${user.id}`);
  assert.deepEqual(empty.toolTraces, []);
  assert.equal(empty.cart.items.length, 0);
  const unrelated = await executeNaturalLanguageCommand('What is the capital of France?', 'demo', user.id, `unrelated-${user.id}`);
  assert.deepEqual(unrelated.toolTraces, []);
  assert.equal(unrelated.cart.items.length, 0);
});
