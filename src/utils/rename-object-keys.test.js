import test from 'node:test';
import assert from 'node:assert/strict';
import { renameKeys } from './rename-object-keys.js';

test('renameKeys renombra solo las claves indicadas y conserva el resto', () => {
  const input = { a: 1, b: 2, c: 3 };
  assert.deepEqual(renameKeys(input, { a: 'x' }), { x: 1, b: 2, c: 3 });
});

test('renameKeys sin mapa devuelve una copia con las mismas claves', () => {
  const input = { a: 1, b: 2 };
  const result = renameKeys(input, {});
  assert.deepEqual(result, { a: 1, b: 2 });
  assert.notEqual(result, input);
});

test('renameKeys con objeto vacío devuelve objeto vacío', () => {
  assert.deepEqual(renameKeys({}, { a: 'x' }), {});
});
