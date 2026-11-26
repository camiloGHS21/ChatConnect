import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularDvDian, DOC_TYPES, INITIAL_SUPPLIER_FORM } from './supplierUtils.js';

test('calcularDvDian calcula el dígito de verificación (Módulo 11)', () => {
  assert.equal(calcularDvDian('900134788'), '5');
  assert.equal(calcularDvDian('800197268'), '4');
  assert.equal(calcularDvDian('860007338'), '6');
  assert.equal(calcularDvDian('890903938'), '8');
  assert.equal(calcularDvDian('830053463'), '5');
});

test('calcularDvDian limpia caracteres no numéricos del NIT', () => {
  assert.equal(calcularDvDian('901.232.456-1'), '3');
});

test('calcularDvDian devuelve cadena vacía sin dígitos', () => {
  assert.equal(calcularDvDian(''), '');
  assert.equal(calcularDvDian('abc'), '');
  assert.equal(calcularDvDian(null), '');
  assert.equal(calcularDvDian(undefined), '');
});

test('INITIAL_SUPPLIER_FORM y DOC_TYPES conservan su contrato', () => {
  assert.equal(INITIAL_SUPPLIER_FORM.tipo_persona, 'juridica');
  assert.equal(INITIAL_SUPPLIER_FORM.tipo_documento, 'NIT');
  assert.equal(DOC_TYPES[0].id, 'NIT');
  assert.ok(DOC_TYPES.every((doc) => typeof doc.id === 'string' && typeof doc.nombre === 'string'));
});
