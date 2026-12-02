import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createFunctionalHarness, sessionKey } from '../../../../test-utils/functionalHarness.js';

let h;
let Tab;
let usuarios;
let patchs;
let posts;

const YO = { id: 1, nombre: 'Marta', apellido: 'Gómez', email: 'marta@x.co', rol: 'administrador', estado: 'activo', ultimo_login: null };
const ASESOR = { id: 2, nombre: 'Luis', apellido: '', email: 'luis@x.co', rol: 'asesor', estado: 'activo', ultimo_login: '2026-12-01T15:00:00Z' };

const sesion = () => {
  document.cookie = `${sessionKey}=${encodeURIComponent(JSON.stringify({ token: 't', user: { id: 1, empresa_id: 4, rol: 'administrador' }, empresa: { id: 4 } }))}; path=/`;
};
const mount = async () => { sesion(); await h.render(h.wrap(React.createElement(Tab), { route: '/configuracion/usuarios' })); };
const fila = (nombre) => [...document.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(nombre));

before(async () => {
  h = await createFunctionalHarness();
  ({ default: Tab } = await h.load('/src/pages/configuracion/components/usuarios/UsuariosConfigTab.jsx'));
});
beforeEach((t) => {
  h.begin(t);
  usuarios = [structuredClone(YO), structuredClone(ASESOR)];
  patchs = [];
  posts = [];
  t.mock.method(h.http, 'get', async (url) => { assert.equal(url, '/usuarios'); return { data: structuredClone(usuarios) }; });
  t.mock.method(h.http, 'patch', async (url, body) => {
    patchs.push({ url, body });
    const u = usuarios.find((x) => `/usuarios/${x.id}` === url);
    Object.assign(u, body); delete u.password;
    return { data: structuredClone(u) };
  });
  t.mock.method(h.http, 'post', async (url, body) => {
    posts.push({ url, body });
    const nuevo = { id: 3, apellido: '', estado: 'activo', ultimo_login: null, ...body };
    delete nuevo.password;
    return { data: nuevo };
  });
});
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('lista los usuarios de la empresa con rol y estado, y marca al usuario actual', async () => {
  await mount();
  assert.ok(fila('Marta Gómez').textContent.includes('Tú'));
  assert.ok(fila('luis@x.co').textContent.includes('Activo'));
  assert.equal(fila('Luis').querySelector('select').value, 'asesor');
});

test('no permite cambiarse el propio rol ni desactivarse desde la interfaz', async () => {
  await mount();
  const propia = fila('Marta Gómez');
  assert.equal(propia.querySelector('select').disabled, true);
  assert.equal([...propia.querySelectorAll('button')].find((b) => b.textContent === 'Desactivar').disabled, true);
});

test('cambia el rol de un asesor y desactiva su cuenta', async () => {
  await mount();
  await h.change(fila('Luis').querySelector('select'), 'administrador');
  assert.deepEqual(patchs.at(-1), { url: '/usuarios/2', body: { rol: 'administrador' } });
  assert.match(h.text(), /Rol de Luis actualizado/);

  const botonDesactivar = [...fila('Luis').querySelectorAll('button')].find((b) => b.textContent === 'Desactivar');
  await h.click(botonDesactivar);
  assert.deepEqual(patchs.at(-1), { url: '/usuarios/2', body: { estado: 'inactivo' } });
  assert.ok(fila('Luis').textContent.includes('Inactivo'));
});

test('crea un asesor con el formulario y valida la contraseña antes de enviar', async () => {
  await mount();
  await h.click('Nuevo usuario');
  const [nombre, , email, clave] = [...document.querySelectorAll('.modal input')];
  await h.change(nombre, 'Pedro');
  await h.change(email, 'pedro@x.co');
  await h.change(clave, '1234567');
  await h.submit();
  assert.equal(posts.length, 0, 'una contraseña corta no se envía');
  assert.match(h.text(), /al menos 8 caracteres/);

  await h.change(clave, 'clave-segura-1');
  await h.submit();
  assert.deepEqual(posts, [{ url: '/usuarios', body: { nombre: 'Pedro', apellido: '', email: 'pedro@x.co', password: 'clave-segura-1', rol: 'asesor' } }]);
  assert.ok(fila('pedro@x.co'));
  assert.equal(document.querySelector('.modal'), null, 'el modal se cierra al crear');
});

test('si el servidor rechaza la creación, el modal sigue abierto con el motivo', async (t) => {
  t.mock.method(h.http, 'post', async () => { const e = new Error('409'); e.response = { data: { message: 'Ya existe un usuario con ese correo electrónico' } }; throw e; });
  await mount();
  await h.click('Nuevo usuario');
  const [nombre, , email, clave] = [...document.querySelectorAll('.modal input')];
  await h.change(nombre, 'Luis'); await h.change(email, 'luis@x.co'); await h.change(clave, 'clave-segura-1');
  await h.submit();
  assert.match(document.querySelector('.modal').textContent, /Ya existe un usuario con ese correo/);
});

test('restablece la contraseña de un usuario', async () => {
  await mount();
  await h.click([...fila('Luis').querySelectorAll('button')].find((b) => b.textContent === 'Contraseña'));
  await h.change(document.querySelector('.modal input[type="password"]'), 'otra-clave-123');
  await h.submit();
  assert.deepEqual(patchs.at(-1), { url: '/usuarios/2', body: { password: 'otra-clave-123' } });
  assert.match(h.text(), /Contraseña de Luis restablecida/);
});

test('muestra el error del servidor al cambiar un rol (p. ej. último administrador)', async (t) => {
  t.mock.method(h.http, 'patch', async () => { const e = new Error('400'); e.response = { data: { message: 'La empresa debe conservar al menos un administrador activo' } }; throw e; });
  await mount();
  await h.change(fila('Luis').querySelector('select'), 'administrador');
  assert.match(h.text(), /al menos un administrador activo/);
});
