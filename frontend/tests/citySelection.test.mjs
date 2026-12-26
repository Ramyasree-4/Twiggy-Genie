import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSharedCity } from '../src/context/citySelection.ts';

for (const city of ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune']) {
  test(`restored profile ${city} supplies the shared default`, () => {
    assert.equal(resolveSharedCity(city, false, 'All'), city);
    assert.equal(resolveSharedCity(city, true, 'All'), 'All');
    // A fresh mount restores the profile and resets the temporary All selection.
    assert.equal(resolveSharedCity(city, false, 'All'), city);
  });
}
test('switching users uses the current profile and logout clears the selection', () => {
  assert.equal(resolveSharedCity('Bengaluru', false, 'All'), 'Bengaluru');
  assert.equal(resolveSharedCity(undefined, false, 'All'), 'All');
  assert.equal(resolveSharedCity('Pune', false, 'All'), 'Pune');
});
