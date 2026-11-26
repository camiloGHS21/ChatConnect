import test from 'node:test';
import assert from 'node:assert/strict';
import { kebabToTitleCase, snakeToTitleCase, toAlphaNumber, toSentenceCase } from './change-casing.js';

test('snakeToTitleCase convierte snake_case a Título Con Espacios', () => {
  assert.equal(snakeToTitleCase('nuevo_producto'), 'Nuevo Producto');
  assert.equal(snakeToTitleCase('a_b_c'), 'A B C');
  assert.equal(snakeToTitleCase('__doble__'), 'Doble');
  assert.equal(snakeToTitleCase('single'), 'Single');
});

test('kebabToTitleCase convierte kebab-case a Título Con Espacios', () => {
  assert.equal(kebabToTitleCase('nuevo-producto'), 'Nuevo Producto');
  assert.equal(kebabToTitleCase('a-b-c'), 'A B C');
  assert.equal(kebabToTitleCase('--doble--'), 'Doble');
});

test('toSentenceCase pone en mayúscula solo la primera letra', () => {
  assert.equal(toSentenceCase('hola mundo'), 'Hola mundo');
  assert.equal(toSentenceCase(''), '');
});

test('toAlphaNumber abrevia miles, millones y billones', () => {
  assert.equal(toAlphaNumber(999), 999);
  assert.equal(toAlphaNumber(1500), '1.5K');
  assert.equal(toAlphaNumber(2_500_000), '2.5M');
  assert.equal(toAlphaNumber(3_000_000_000), '3B');
  assert.equal(toAlphaNumber(1_200_000_000_000), '1.2T');
});
