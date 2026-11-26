import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createFunctionalHarness, deferred, sessionKey } from '../../test-utils/functionalHarness.js';

let h;
let LoginForm;
const credentials = { email: 'ana@example.com', password: 'clave-segura' };
const session = { token: 'jwt-test', user: { id: 8, nombre: 'Ana', empresa_id: 3 }, empresa: { id: 3 } };
const mount = (route = '/auth/sign-in') => h.render(h.wrap(React.createElement(LoginForm), { route }));
const fill = async (email = credentials.email, password = credentials.password) => {
  await h.change('#email-id', email);
  await h.change('#password-id', password);
};

before(async () => {
  h = await createFunctionalHarness();
  ({ default: LoginForm } = await h.load('/src/pages/sign-in/LoginForm.jsx'));
});
beforeEach((t) => h.begin(t));
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('campos vacíos muestran errores reales y no envían credenciales', async () => {
  await mount();
  await fill('', '');
  await h.submit();
  assert.match(h.text(), /Por favor ingresa tu correo/);
  assert.match(h.text(), /Por favor ingresa tu contraseña/);
  assert.equal(document.querySelectorAll('input.is-invalid').length, 2);
  assert.equal(h.http.post.mock.callCount(), 0);
  assert.equal(h.session().isAuthenticated, false);
});

test('correo inválido bloquea envío y al corregirlo desaparece el error', async (t) => {
  t.mock.method(h.http, 'post', async () => ({ data: session }));
  await mount();
  await fill('no-es-correo', credentials.password);
  await h.submit();
  assert.match(h.text(), /Ingresa un correo electrónico válido/);
  assert.equal(h.http.post.mock.callCount(), 0);
  await h.change('#email-id', credentials.email);
  await h.submit();
  assert.doesNotMatch(h.text(), /Ingresa un correo electrónico válido/);
  assert.equal(h.session().isAuthenticated, true);
});

test('contraseña obligatoria incluso con correo válido', async () => {
  await mount();
  await fill(credentials.email, '');
  await h.submit();
  assert.match(h.text(), /Por favor ingresa tu contraseña/);
  assert.equal(h.query('#email-id').classList.contains('is-invalid'), false);
  assert.equal(h.http.post.mock.callCount(), 0);
});

test('mostrar/ocultar contraseña conserva su valor y no envía el formulario', async () => {
  await mount();
  await fill();
  assert.equal(h.query('#password-id').type, 'password');
  await h.click(h.query('[aria-label="Mostrar contraseña"]'));
  assert.equal(h.query('#password-id').type, 'text');
  assert.equal(h.query('#password-id').value, credentials.password);
  await h.click(h.query('[aria-label="Ocultar contraseña"]'));
  assert.equal(h.query('#password-id').type, 'password');
  assert.equal(h.http.post.mock.callCount(), 0);
  assert.equal(h.query('a').getAttribute('href'), '/auth/reset-pass');
});

test('login pendiente bloquea doble click; éxito persiste sesión y navega al dashboard', async (t) => {
  const pending = deferred();
  t.mock.method(h.http, 'post', (url, body) => {
    assert.equal(url, '/login');
    assert.deepEqual(body, credentials);
    return pending.promise;
  });
  await mount();
  await fill();
  await h.click('Iniciar Sesión');
  assert.equal(h.button('Iniciando sesión...').disabled, true);
  assert.equal(h.session().isAuthenticated, false);
  await h.click('Iniciando sesión...');
  assert.equal(h.http.post.mock.callCount(), 1);
  await act(async () => pending.resolve({ data: session }));
  assert.deepEqual(h.session(), { user: session, isAuthenticated: true, path: '/dashboard' });
  assert.deepEqual(JSON.parse(localStorage.getItem(sessionKey)), session);
  assert.ok(document.cookie.includes(sessionKey));
  assert.match(h.text(), /¡Bienvenido de nuevo, Ana!/);
  assert.ok(h.query('.toast.bg-success'));
  assert.equal(h.button('Iniciar Sesión').disabled, false);
});

test('login respeta redirectTo y usa saludo genérico si no viene nombre', async (t) => {
  t.mock.method(h.http, 'post', async () => ({ data: { token: 'jwt-test' } }));
  await mount('/auth/sign-in?redirectTo=%2Fpedidos%3Festado%3Dpendiente');
  await fill();
  await h.submit();
  assert.equal(h.session().path, '/pedidos?estado=pendiente');
  assert.match(h.text(), /Bienvenido de nuevo, Usuario/);
});

for (const [name, error, expected] of [
  ['error backend prioritario', { response: { data: { error: 'Credenciales inválidas', message: 'Otro error' } } }, 'Credenciales inválidas'],
  ['message backend', { response: { data: { message: 'Cuenta bloqueada' } } }, 'Cuenta bloqueada'],
  ['fallo de red', new Error('Network Error'), 'Network Error'],
  ['error sin mensaje', {}, 'Error de conexión con el servidor'],
]) {
  test(`rechazo de login: ${name} no guarda sesión ni navega y permite reintentar`, async (t) => {
    t.mock.method(h.http, 'post', async () => { throw error; });
    await mount();
    await fill();
    await h.submit();
    assert.equal(h.query('.toast.bg-danger .toast-body').textContent, expected);
    assert.deepEqual(h.session(), { user: null, isAuthenticated: false, path: '/auth/sign-in' });
    assert.equal(localStorage.getItem(sessionKey), null);
    assert.equal(document.cookie, '');
    assert.equal(h.button('Iniciar Sesión').disabled, false);
    t.mock.method(h.http, 'post', async () => ({ data: session }));
    await h.submit();
    assert.equal(h.session().path, '/dashboard');
    assert.equal(h.session().isAuthenticated, true);
  });
}

test('respuesta sin token no autentica ni muestra bienvenida y libera el botón', async (t) => {
  t.mock.method(h.http, 'post', async () => ({ data: { user: session.user } }));
  await mount();
  await fill();
  await h.submit();
  assert.equal(h.session().isAuthenticated, false);
  assert.equal(h.session().path, '/auth/sign-in');
  assert.equal(localStorage.getItem(sessionKey), null);
  assert.doesNotMatch(h.text(), /Bienvenido/);
  assert.equal(h.button('Iniciar Sesión').disabled, false);
});
