import test from 'node:test';
import assert from 'node:assert/strict';
import { esAdmin, normalizarRol, rolDeSesion } from './roles.js';

test('administrador en cualquier capitalización y los valores históricos son admin', () => {
  for (const rol of ['administrador', 'Administrador', 'ADMIN', ' admin ', 'usuario']) {
    assert.equal(esAdmin(rol), true, rol);
  }
});

test('asesor, roles desconocidos y ausentes no son admin', () => {
  for (const rol of ['asesor', 'Asesor', 'invitado', '', null, undefined]) {
    assert.equal(esAdmin(rol), false, String(rol));
  }
});

test('lee el rol de la sesión guardada', () => {
  assert.equal(rolDeSesion({ user: { rol: 'asesor' } }), 'asesor');
  assert.equal(rolDeSesion(null), undefined);
  assert.equal(normalizarRol('  ASESOR '), 'asesor');
});
