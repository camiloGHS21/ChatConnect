import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { createSsrLoader } from '../../test-utils/viteSsr.js';

let dom;
let ssr;
let createRoot;
let MemoryRouter;
let ChatPage;
let productoService;
let root;
let container;
let poll;
let modeChanges;
let conversations;
let messages;
const originalGlobals = new Map();

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [key, value] of Object.entries(globals)) {
    originalGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  ({ createRoot } = await import('react-dom/client'));
  ({ MemoryRouter } = await import('react-router-dom'));
  ssr = await createSsrLoader();
  ({ default: productoService } = await ssr.load('/src/services/productoService.js'));
  ({ default: ChatPage } = await ssr.load('/src/pages/chat/page.jsx'));
});

after(async () => {
  await ssr?.close();
  dom?.window.close();
  for (const [key, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

beforeEach((t) => {
  conversations = [
    { id: 1, nombre: 'Cliente IA uno', modo: 'ia' },
    { id: 2, nombre: 'Cliente IA dos', modo: 'ia' },
    { id: 3, nombre: 'Cliente humano', modo: 'humano' },
  ];
  messages = new Map(conversations.map(({ id }) => [id, [
    { id: id * 100, emisor: 'cliente', texto: `Mensaje del chat ${id}`, tipo: 'text' },
  ]]));
  modeChanges = [];
  poll = null;
  t.mock.method(productoService, 'getConversaciones', async () => structuredClone(conversations));
  t.mock.method(productoService, 'getMensajesConversacion', async (id) => structuredClone(messages.get(id)));
  t.mock.method(productoService, 'cambiarModoConversacion', async (id, modo) => {
    modeChanges.push({ id, modo });
    conversations.find((chat) => chat.id === id).modo = modo;
    return { ok: true, conversacionId: id, modo };
  });
  const realSetInterval = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (callback, delay, ...args) => {
    if (delay === 4000) {
      poll = callback;
      return undefined;
    }
    return realSetInterval(callback, delay, ...args);
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const mount = async () => {
  await act(async () => {
    root.render(React.createElement(MemoryRouter, {
      future: { v7_startTransition: true, v7_relativeSplatPath: true },
    }, React.createElement(ChatPage)));
  });
};

const clickButton = async (text) => {
  const button = [...container.querySelectorAll('button')]
    .find((element) => element.textContent.includes(text));
  assert.ok(button, `No se encontró el botón: ${text}`);
  await act(async () => button.click());
};

const assertMode = (mode) => {
  const expected = mode === 'ia' ? 'Piloto Automático IA:' : 'Atención Asesor Activa:';
  assert.ok(container.textContent.includes(expected), `Se esperaba el modo ${mode}`);
};

test('abrir y alternar chats IA no envía ningún cambio de modo', async () => {
  await mount();
  assertMode('ia');
  await clickButton('Cliente IA dos');
  assertMode('ia');
  assert.ok(container.textContent.includes('Mensaje del chat 2'));
  await clickButton('Cliente IA uno');
  assertMode('ia');
  assert.deepEqual(modeChanges, []);
});

test('recibir mensajes nuevos por polling mantiene la IA activa', async () => {
  await mount();
  messages.get(1).push({ id: 101, emisor: 'cliente', texto: 'Mensaje nuevo', tipo: 'text' });
  assert.equal(typeof poll, 'function');
  await act(async () => poll());
  assert.ok(container.textContent.includes('Mensaje nuevo'));
  assertMode('ia');
  assert.deepEqual(modeChanges, []);
});

test('volver a IA desde un chat humano no lo devuelve automáticamente a asesor', async () => {
  await mount();
  await clickButton('Cliente humano');
  assertMode('humano');
  await clickButton('Cambiar a Bot IA');
  assertMode('ia');
  messages.get(3).push({ id: 301, emisor: 'cliente', texto: 'Hola de nuevo', tipo: 'text' });
  await act(async () => poll());
  assertMode('ia');
  await clickButton('Cliente IA uno');
  await clickButton('Cliente humano');
  assertMode('ia');
  assert.deepEqual(modeChanges, [{ id: 3, modo: 'ia' }]);
});

test('solo el botón cambia a asesor y cada conversación conserva su propio modo', async () => {
  await mount();
  await clickButton('Cambiar a Asesor');
  assertMode('humano');
  await clickButton('Cliente IA dos');
  assertMode('ia');
  await clickButton('Cliente IA uno');
  assertMode('humano');
  await clickButton('Cambiar a Bot IA');
  assertMode('ia');
  assert.deepEqual(modeChanges, [{ id: 1, modo: 'humano' }, { id: 1, modo: 'ia' }]);
});

test('nota interna: se guarda sin enviar por WhatsApp, incluso en modo IA, y se muestra distinta', async (t) => {
  const { default: chatNotaService } = await ssr.load('/src/services/chatNotaService.js');
  const enviadas = [];
  t.mock.method(chatNotaService, 'crear', async (id, texto) => {
    enviadas.push({ id, texto });
    return { id: 900, emisor: 'nota', tipo: 'nota_interna', texto, autor: 'Ana Pérez', hora: '10:00' };
  });
  let enviadosAlCliente = 0;
  t.mock.method(productoService, 'enviarMensajeTexto', async () => { enviadosAlCliente += 1; return {}; });

  await mount();
  assertMode('ia');
  const input = () => [...container.querySelectorAll('input[type="text"]')].find((el) => /Modo Bot IA|nota interna|asesor|Esperando/i.test(el.placeholder));
  assert.equal(input().disabled, true, 'en modo IA no se puede responder al cliente');

  await clickButton('Nota interna');
  assert.equal(input().disabled, false, 'la nota interna sí se puede escribir en modo IA');
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input(), 'Pide factura electrónica');
    input().dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await clickButton('Guardar nota');

  assert.deepEqual(enviadas, [{ id: 1, texto: 'Pide factura electrónica' }]);
  assert.equal(enviadosAlCliente, 0, 'la nota no se envía por WhatsApp');
  const nota = container.querySelector('[data-testid="nota-interna"]');
  assert.ok(nota, 'la nota aparece en el hilo');
  assert.match(nota.textContent, /Nota interna · Ana Pérez/);
  assert.match(nota.textContent, /Pide factura electrónica/);
  assert.match(nota.textContent, /no se envió al cliente/);
  assert.equal(input().value, '');
});

test('nota interna: si falla el guardado conserva el texto para reintentar', async (t) => {
  const { default: chatNotaService } = await ssr.load('/src/services/chatNotaService.js');
  t.mock.method(chatNotaService, 'crear', async () => { throw new Error('500'); });
  await mount();
  await clickButton('Nota interna');
  const input = () => [...container.querySelectorAll('input[type="text"]')].find((el) => /Modo Bot IA|nota interna|asesor|Esperando/i.test(el.placeholder));
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input(), 'Importante');
    input().dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await clickButton('Guardar nota');
  assert.equal(input().value, 'Importante');
  assert.equal(container.querySelector('[data-testid="nota-interna"]'), null);
});
