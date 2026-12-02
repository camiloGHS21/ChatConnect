import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { cargarSdkFacebook, interpretarMensajeSignup, lanzarEmbeddedSignup } from './embeddedSignup.js';

const crearVentana = () => new JSDOM('<!doctype html><body></body>', { url: 'https://app.test/' }).window;
const mensaje = (win, data, origin = 'https://www.facebook.com') =>
  win.dispatchEvent(new win.MessageEvent('message', { data, origin }));
const FINISH = { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { phone_number_id: 'PH1', waba_id: 'WABA1', business_id: 'BIZ1' } };

test('interpretarMensajeSignup acepta solo mensajes de facebook.com', () => {
  assert.deepEqual(interpretarMensajeSignup({ origin: 'https://www.facebook.com', data: FINISH }), {
    tipo: 'FINISH',
    datos: { phone_number_id: 'PH1', waba_id: 'WABA1', business_account_id: 'BIZ1' },
  });
  assert.equal(interpretarMensajeSignup({ origin: 'https://evil.com', data: FINISH }), null);
  assert.equal(interpretarMensajeSignup({ origin: 'https://facebook.com.evil.com', data: FINISH }), null);
  assert.equal(interpretarMensajeSignup({ origin: 'https://business.facebook.com', data: JSON.stringify(FINISH) }).tipo, 'FINISH');
  assert.equal(interpretarMensajeSignup({ origin: 'https://www.facebook.com', data: 'no es json' }), null);
  assert.equal(interpretarMensajeSignup({ origin: 'https://www.facebook.com', data: { type: 'OTRO' } }), null);
});

test('interpretarMensajeSignup reconoce cancelación y error', () => {
  const o = 'https://www.facebook.com';
  assert.equal(interpretarMensajeSignup({ origin: o, data: { type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: {} } }).tipo, 'CANCEL');
  const err = interpretarMensajeSignup({ origin: o, data: { type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'boom' } } });
  assert.deepEqual([err.tipo, err.mensaje], ['ERROR', 'boom']);
});

test('lanzarEmbeddedSignup combina el code de FB.login con la sesión (mensaje antes del callback)', async () => {
  const win = crearVentana();
  let opciones;
  win.FB = { login: (cb, o) => { opciones = o; mensaje(win, FINISH); cb({ authResponse: { code: 'CODE1' } }); } };
  const r = await lanzarEmbeddedSignup({ configId: 'CFG', win });
  assert.deepEqual(r, { code: 'CODE1', phone_number_id: 'PH1', waba_id: 'WABA1', business_account_id: 'BIZ1' });
  assert.equal(opciones.config_id, 'CFG');
  assert.equal(opciones.response_type, 'code');
  assert.equal(opciones.override_default_response_type, true);
});

test('lanzarEmbeddedSignup funciona si el mensaje llega después del callback', async () => {
  const win = crearVentana();
  win.FB = { login: (cb) => { cb({ authResponse: { code: 'CODE2' } }); setTimeout(() => mensaje(win, FINISH), 5); } };
  assert.equal((await lanzarEmbeddedSignup({ configId: 'CFG', win })).waba_id, 'WABA1');
});

test('lanzarEmbeddedSignup envía solo el code si Meta no manda la sesión', async () => {
  const win = crearVentana();
  win.FB = { login: (cb) => cb({ authResponse: { code: 'CODE3' } }) };
  assert.deepEqual(await lanzarEmbeddedSignup({ configId: 'CFG', win, esperaSesionMs: 10 }), { code: 'CODE3' });
});

test('lanzarEmbeddedSignup rechaza al cancelar, ante error de Meta o sin config_id', async () => {
  const win = crearVentana();
  win.FB = { login: (cb) => cb({}) };
  await assert.rejects(lanzarEmbeddedSignup({ configId: 'CFG', win }), /inicio de sesión/);

  win.FB = { login: () => mensaje(win, { type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: {} }) };
  await assert.rejects(lanzarEmbeddedSignup({ configId: 'CFG', win }), /Cancelaste/);

  await assert.rejects(lanzarEmbeddedSignup({ configId: '', win }), /META_EMBEDDED_SIGNUP_CONFIG_ID/);
});

test('lanzarEmbeddedSignup ignora mensajes de orígenes ajenos y limpia su listener', async () => {
  const win = crearVentana();
  let quitado = false;
  const quitar = win.removeEventListener.bind(win);
  win.removeEventListener = (...a) => { quitado = true; return quitar(...a); };
  win.FB = { login: (cb) => { mensaje(win, FINISH, 'https://evil.com'); cb({ authResponse: { code: 'C' } }); } };
  assert.deepEqual(await lanzarEmbeddedSignup({ configId: 'CFG', win, esperaSesionMs: 10 }), { code: 'C' });
  assert.equal(quitado, true);
});

test('cargarSdkFacebook inyecta el script una vez, inicializa FB con la app y reutiliza el SDK', async () => {
  const win = crearVentana();
  const inicializaciones = [];
  const promesa = cargarSdkFacebook({ appId: 'APP', apiVersion: 'v21.0', win });
  const script = win.document.getElementById('facebook-jssdk');
  assert.match(script.src, /^https:\/\/connect\.facebook\.net\//);
  win.FB = { init: (o) => inicializaciones.push(o) };
  win.fbAsyncInit();
  assert.equal(await promesa, win.FB);
  assert.deepEqual(inicializaciones, [{ appId: 'APP', autoLogAppEvents: true, xfbml: false, version: 'v21.0' }]);

  await cargarSdkFacebook({ appId: 'APP', apiVersion: 'v21.0', win });
  assert.equal(inicializaciones.length, 1);
  assert.equal(win.document.querySelectorAll('#facebook-jssdk').length, 1);
});

test('cargarSdkFacebook exige appId y falla si el script no descarga', async () => {
  await assert.rejects(cargarSdkFacebook({ appId: '', apiVersion: 'v21.0', win: crearVentana() }), /META_APP_ID/);
  const win = crearVentana();
  const promesa = cargarSdkFacebook({ appId: 'APP', apiVersion: 'v21.0', win });
  win.document.getElementById('facebook-jssdk').onerror();
  await assert.rejects(promesa, /descargar el SDK/);
});
