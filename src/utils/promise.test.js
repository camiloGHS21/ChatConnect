import test from 'node:test';
import assert from 'node:assert/strict';
import { sleep } from './promise.js';

test('sleep devuelve una promesa que resuelve tras el retraso indicado', async () => {
  const start = Date.now();
  const value = await sleep(25);
  const elapsed = Date.now() - start;
  assert.equal(value, undefined);
  assert.ok(elapsed >= 20, `esperaba al menos 20ms, obtuve ${elapsed}ms`);
});
