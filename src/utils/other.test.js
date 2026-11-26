import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFileSize, getRatingVariant, getStockStatus } from './other.js';

test('getStockStatus clasifica agotado, limitado y disponible', () => {
  assert.deepEqual(getStockStatus(0), { variant: 'danger', text: 'Agotado' });
  assert.deepEqual(getStockStatus(-3), { variant: 'danger', text: 'Agotado' });
  assert.deepEqual(getStockStatus(5), { variant: 'primary', text: 'Existencias limitadas' });
  assert.deepEqual(getStockStatus(10), { variant: 'primary', text: 'Existencias limitadas' });
  assert.deepEqual(getStockStatus(11), { variant: 'success', text: 'Disponible' });
});

test('getRatingVariant devuelve danger, warning o success según el puntaje', () => {
  assert.equal(getRatingVariant(1), 'danger');
  assert.equal(getRatingVariant(3), 'warning');
  assert.equal(getRatingVariant(4), 'success');
});

test('formatFileSize formatea bytes, KB y MB con decimales configurables', () => {
  assert.equal(formatFileSize(0), '0 Bytes');
  assert.equal(formatFileSize(1024), '1 KB');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(1024 * 1024), '1 MB');
  assert.equal(formatFileSize(1536, 0), '2 KB');
});
