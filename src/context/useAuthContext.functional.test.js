import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createFunctionalHarness, sessionKey } from '../test-utils/functionalHarness.js';

let h;
let useAuthContext;
let useNavigationType;
const saved = { token: 'jwt-session', user: { id: 7, nombre: 'Laura' }, empresa: { id: 2 } };
const cookie = (session) => {
  document.cookie = `${sessionKey}=${encodeURIComponent(JSON.stringify(session))}; path=/`;
};
function Controls() {
  const auth = useAuthContext();
  return React.createElement('div', null,
    React.createElement('button', { onClick: () => auth.saveSession(saved) }, 'Guardar sesión'),
    React.createElement('button', { onClick: auth.removeSession }, 'Cerrar sesión'),
    React.createElement('output', { id: 'navigation-type' }, useNavigationType()));
}
const mount = () => h.render(h.wrap(React.createElement(Controls), {
  route: '/pedidos', notifications: false,
}));

before(async () => {
  h = await createFunctionalHarness();
  ({ useNavigationType } = await import('react-router-dom'));
  ({ useAuthContext } = await h.load('/src/context/useAuthContext.jsx'));
});
beforeEach((t) => h.begin(t));
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('sin persistencia inicia desautenticado', async () => {
  await mount();
  assert.deepEqual(h.session(), { user: null, isAuthenticated: false, path: '/pedidos' });
});

test('cookie tiene prioridad sobre localStorage', async () => {
  cookie(saved);
  localStorage.setItem(sessionKey, JSON.stringify({ token: 'viejo' }));
  await mount();
  assert.equal(h.session().isAuthenticated, true);
  assert.deepEqual(h.session().user, saved);
});

test('sin cookie recupera sesión desde localStorage', async () => {
  localStorage.setItem(sessionKey, JSON.stringify(saved));
  await mount();
  assert.deepEqual(h.session().user, saved);
  assert.equal(h.session().isAuthenticated, true);
});

for (const source of ['cookie', 'localStorage']) {
  test(`${source} corrupto no rompe el render y permite iniciar sesión después`, async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    if (source === 'cookie') document.cookie = `${sessionKey}=invalid-json; path=/`;
    else localStorage.setItem(sessionKey, 'invalid-json');
    await mount();
    assert.equal(h.session().isAuthenticated, false);
    assert.equal(log.mock.callCount(), 1);
    await h.click('Guardar sesión');
    assert.deepEqual(h.session().user, saved);
    assert.deepEqual(JSON.parse(localStorage.getItem(sessionKey)), saved);
  });
}

test('guardar actualiza consumidores, cookie y almacenamiento; remount restaura la sesión', async () => {
  await mount();
  await h.click('Guardar sesión');
  assert.deepEqual(h.session().user, saved);
  assert.equal(h.session().isAuthenticated, true);
  assert.deepEqual(JSON.parse(localStorage.getItem(sessionKey)), saved);
  const raw = document.cookie.split('; ').find((part) => part.startsWith(`${sessionKey}=`));
  assert.deepEqual(JSON.parse(decodeURIComponent(raw.slice(sessionKey.length + 1))), saved);
  // Removing the provider's subtree destroys its in-memory state without clearing storage.
  await h.render(null);
  await mount();
  assert.deepEqual(h.session().user, saved);
});

test('logout borra ambas persistencias, actualiza consumidores y reemplaza ruta por login', async () => {
  cookie(saved);
  localStorage.setItem(sessionKey, JSON.stringify(saved));
  await mount();
  await h.click('Cerrar sesión');
  assert.deepEqual(h.session(), { user: null, isAuthenticated: false, path: '/auth/sign-in' });
  assert.equal(document.cookie, '');
  assert.equal(localStorage.getItem(sessionKey), null);
  assert.equal(h.query('#navigation-type').textContent, 'REPLACE');
  await h.render(null);
  await mount();
  assert.equal(h.session().isAuthenticated, false);
});

test('si localStorage falla, guardar y cerrar siguen actualizando el estado React', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(window.Storage.prototype, 'setItem', () => { throw new Error('Quota exceeded'); });
  t.mock.method(window.Storage.prototype, 'removeItem', () => { throw new Error('Storage blocked'); });
  await mount();
  await h.click('Guardar sesión');
  assert.deepEqual(h.session().user, saved);
  await h.click('Cerrar sesión');
  assert.equal(h.session().isAuthenticated, false);
  assert.equal(h.session().path, '/auth/sign-in');
});

test('consumir el contexto fuera del proveedor produce un error explicativo', async (t) => {
  t.mock.method(console, 'error', () => {});
  class Boundary extends React.Component {
    state = { error: null };
    static getDerivedStateFromError(error) { return { error }; }
    componentDidCatch() {}
    render() { return this.state.error ? this.state.error.message : this.props.children; }
  }
  await h.render(React.createElement(Boundary, null, React.createElement(Controls)));
  assert.match(h.text(), /useAuthContext must be used within an AuthProvider/);
});
