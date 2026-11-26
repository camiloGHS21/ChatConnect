import test, { after, afterEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createSsrLoader } from '../test-utils/viteSsr.js';

let ssr;
let sesion;
const almacen = new Map();
const localStorageFalso = {
  getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
  setItem: (k, v) => almacen.set(k, String(v)),
  removeItem: (k) => almacen.delete(k),
};

before(async () => {
  globalThis.window = { localStorage: localStorageFalso };
  ssr = await createSsrLoader();
  sesion = await ssr.load('/src/helpers/sesion.js');
});
afterEach(() => almacen.clear());
after(async () => {
  delete globalThis.window;
  await ssr.close();
});

const guardar = (valor) => almacen.set(sesion.AUTH_SESSION_KEY, typeof valor === 'string' ? valor : JSON.stringify(valor));

test('leerSesion devuelve la sesión persistida en localStorage', () => {
  guardar({ token: 'abc', user: { empresa_id: 5 } });
  assert.deepEqual(sesion.leerSesion(), { token: 'abc', user: { empresa_id: 5 } });
});

test('leerSesion devuelve null sin sesión o con JSON corrupto', () => {
  assert.equal(sesion.leerSesion(), null);
  guardar('{no-es-json');
  assert.equal(sesion.leerSesion(), null);
});

test('getEmpresaIdSesion usa la empresa del usuario y, si falta, la de la empresa', () => {
  guardar({ user: { empresa_id: 12 }, empresa: { id: 99 } });
  assert.equal(sesion.getEmpresaIdSesion(), 12);
  guardar({ user: {}, empresa: { id: '7' } });
  assert.equal(sesion.getEmpresaIdSesion(), 7);
});

test('getEmpresaIdSesion devuelve 1 solo cuando no hay una empresa válida', () => {
  assert.equal(sesion.getEmpresaIdSesion(), 1);
  guardar({ user: { empresa_id: 'abc' } });
  assert.equal(sesion.getEmpresaIdSesion(), 1);
  guardar({ user: { empresa_id: -4 } });
  assert.equal(sesion.getEmpresaIdSesion(), 1);
});

test('borrarSesion elimina la sesión de localStorage', () => {
  guardar({ token: 'abc' });
  sesion.borrarSesion();
  assert.equal(almacen.has(sesion.AUTH_SESSION_KEY), false);
});
