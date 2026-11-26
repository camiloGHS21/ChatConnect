import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleDocumentAttribute } from './layout.js';

/**
 * `layout.js` solo toca el global `document` dentro de la función (no al importar),
 * por lo que se puede importar en Node puro e inyectar un doble de document por llamada.
 */
const crearElemento = () => {
  const atributos = {};
  return {
    atributos,
    getAttribute: (nombre) => (nombre in atributos ? atributos[nombre] : null),
    setAttribute(nombre, valor) {
      atributos[nombre] = valor;
    },
    removeAttribute(nombre) {
      delete atributos[nombre];
    },
  };
};

const crearDocumento = (body = {}) => {
  const etiquetas = {};
  const consultas = [];
  return {
    body,
    etiquetas,
    consultas,
    getElementsByTagName(etiqueta) {
      consultas.push(etiqueta);
      if (!etiquetas[etiqueta]) etiquetas[etiqueta] = [crearElemento()];
      return etiquetas[etiqueta];
    },
  };
};

const conDocumento = (documento, callback) => {
  const anterior = globalThis.document;
  globalThis.document = documento;
  try {
    return callback();
  } finally {
    globalThis.document = anterior;
  }
};

test('Agrega el atributo al elemento <html> cuando todavía no existe', () => {
  const documento = crearDocumento();

  conDocumento(documento, () => toggleDocumentAttribute('data-theme', 'dark'));

  assert.deepEqual(documento.consultas, ['html']);
  assert.deepEqual(documento.etiquetas.html[0].atributos, { 'data-theme': 'dark' });
});

test('Reemplaza el valor del atributo existente y conserva el nombre del atributo', () => {
  const documento = crearDocumento();
  const html = documento.getElementsByTagName('html')[0];
  html.setAttribute('data-theme', 'light');

  conDocumento(documento, () => toggleDocumentAttribute('data-theme', 'semidark'));

  assert.deepEqual(documento.etiquetas.html[0].atributos, { 'data-theme': 'semidark' });
});

test('Elimina el atributo cuando existe y remove es verdadero', () => {
  const documento = crearDocumento();
  documento.getElementsByTagName('html')[0].setAttribute('data-layout', 'vertical');

  conDocumento(documento, () => toggleDocumentAttribute('data-layout', 'horizontal', true));

  assert.deepEqual(documento.etiquetas.html[0].atributos, {});
});

test('Al pedir eliminar un atributo inexistente se agrega con el valor indicado', () => {
  const documento = crearDocumento();

  conDocumento(documento, () => toggleDocumentAttribute('data-layout', 'vertical', true));

  assert.deepEqual(documento.etiquetas.html[0].atributos, { 'data-layout': 'vertical' });
});

test('Sin remove explícito siempre sobrescribe el valor, aunque ya exista', () => {
  const documento = crearDocumento();
  documento.getElementsByTagName('html')[0].setAttribute('dir', 'ltr');

  conDocumento(documento, () => toggleDocumentAttribute('dir', 'rtl', undefined));

  assert.equal(documento.etiquetas.html[0].atributos.dir, 'rtl');
});

test('Aplica el cambio sobre la etiqueta indicada en el parámetro tag', () => {
  const documento = crearDocumento();

  conDocumento(documento, () => toggleDocumentAttribute('data-layout', 'vertical', false, 'body'));

  assert.deepEqual(documento.consultas, ['body']);
  assert.deepEqual(documento.etiquetas.body[0].atributos, { 'data-layout': 'vertical' });
  assert.equal(documento.etiquetas.html, undefined);
});

test('No hace nada cuando el documento no tiene body', () => {
  const documento = {
    body: null,
    getElementsByTagName() {
      throw new Error('No debería consultarse la etiqueta sin body');
    },
  };

  assert.doesNotThrow(() => conDocumento(documento, () => toggleDocumentAttribute('data-theme', 'dark')));
});
