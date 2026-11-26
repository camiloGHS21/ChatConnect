import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeImageForMeta } from './imageOptimizer.js';

/**
 * `imageOptimizer.js` usa `Image`, `document.createElement('canvas')` y `URL` en tiempo
 * de ejecución (no al importar), así que se puede importar en Node puro e instalar un
 * doble mínimo de DOM/URL antes de cada llamada.
 *
 * Los tests se ejecutan de forma secuencial dentro del archivo, por lo que mutar
 * variables globales entre casos es seguro.
 */
const installFakeDom = (options = {}) => {
  const {
    width = 2000,
    height = 1000,
    sizeFor = () => 100 * 1024,
    failLoad = false,
    realBlobsOnly = false,
  } = options;

  const env = { toBlobCalls: [], drawImageCalls: [], revoked: [], srcSet: [], urlCounter: 0 };
  const previos = { Image: globalThis.Image, document: globalThis.document, URL: globalThis.URL };

  const crearBlob = (size) => {
    const blob = new Blob([], { type: 'image/webp' });
    Object.defineProperty(blob, 'size', { value: size, configurable: true });
    return blob;
  };

  globalThis.URL = {
    createObjectURL(entrada) {
      if (realBlobsOnly && !(entrada instanceof Blob)) {
        throw new TypeError('URL.createObjectURL solo acepta Blob');
      }
      env.urlCounter += 1;
      return `blob:mock/${env.urlCounter}`;
    },
    revokeObjectURL(url) {
      env.revoked.push(url);
    },
  };

  globalThis.document = {
    createElement(etiqueta) {
      if (etiqueta !== 'canvas') throw new Error(`Etiqueta inesperada: ${etiqueta}`);
      const contexto = {
        fillStyle: null,
        fillRect() {},
        drawImage(...args) {
          env.drawImageCalls.push(args);
        },
      };
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => contexto,
        toBlob(callback, formato, calidad) {
          env.toBlobCalls.push({ formato, calidad, width: canvas.width, height: canvas.height });
          const size = sizeFor(calidad);
          callback(size === null ? null : crearBlob(size));
        },
      };
      return canvas;
    },
  };

  globalThis.Image = class {
    constructor() {
      this.width = width;
      this.height = height;
      this.onload = null;
      this.onerror = null;
    }

    set src(valor) {
      this._src = valor;
      env.srcSet.push(valor);
      if (failLoad) this.onerror();
      else this.onload();
    }

    get src() {
      return this._src;
    }
  };

  env.restore = () => {
    globalThis.Image = previos.Image;
    globalThis.document = previos.document;
    globalThis.URL = previos.URL;
  };

  return env;
};

const conDomFalso = async (options, callback) => {
  const env = installFakeDom(options);
  try {
    return await callback(env);
  } finally {
    env.restore();
  }
};

const archivo = (nombre, bytes = 204800) =>
  new File([new Uint8Array(bytes)], nombre, { type: 'image/png' });

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

test('Convierte a WebP cuadrado 1:1 con recorte centrado y metadatos en español', async () => {
  const original = archivo('foto.png');

  const resultado = await conDomFalso({ width: 2000, height: 1000, sizeFor: () => 100 * 1024 }, () =>
    optimizeImageForMeta(original),
  );

  assert.equal(resultado.isOptimized, true);
  assert.equal(resultado.width, 1000);
  assert.equal(resultado.height, 1000);
  assert.equal(resultado.nombre, 'foto.webp');
  assert.equal(resultado.tamano, '100.0 KB (1:1 WebP)');
  assert.equal(resultado.sizeBytes, 102400);
  assert.equal(resultado.preview, 'blob:mock/2');
  assert.notEqual(resultado.file, original);
  assert.equal(resultado.file.type, 'image/webp');
});

test('Dibuja el recorte centrado sobre un lienzo completamente cuadrado', async () => {
  const env = installFakeDom({ width: 4000, height: 2000, sizeFor: () => 100 * 1024 });
  try {
    await optimizeImageForMeta(archivo('panorama.png'), 1200);
  } finally {
    env.restore();
  }

  assert.equal(env.toBlobCalls.length, 1);
  assert.equal(env.toBlobCalls[0].width, 1200);
  assert.equal(env.toBlobCalls[0].height, 1200);
  assert.equal(env.drawImageCalls.length, 1);
  assert.equal(env.drawImageCalls[0].length, 9);
  assert.deepEqual(env.drawImageCalls[0].slice(1), [1000, 0, 2000, 2000, 0, 0, 1200, 1200]);
});

test('Libera la URL temporal de la imagen y la usa para cargarla', async () => {
  const env = installFakeDom({ sizeFor: () => 100 * 1024 });
  try {
    await optimizeImageForMeta(archivo('foto.png'));
  } finally {
    env.restore();
  }

  assert.deepEqual(env.srcSet, ['blob:mock/1']);
  assert.deepEqual(env.revoked, ['blob:mock/1']);
});

test('No baja de 800 px cuando la imagen original es más pequeña', async () => {
  const env = installFakeDom({ width: 500, height: 500, sizeFor: () => 100 * 1024 });
  let resultado;
  try {
    resultado = await optimizeImageForMeta(archivo('mini.png'));
  } finally {
    env.restore();
  }

  assert.equal(resultado.width, 800);
  assert.equal(resultado.height, 800);
  assert.deepEqual(env.drawImageCalls[0].slice(1), [0, 0, 500, 500, 0, 0, 800, 800]);
});

test('Reduce la calidad progresivamente hasta cumplir el límite de peso', async () => {
  const maxSizeBytes = 450 * 1024;
  const env = installFakeDom({ sizeFor: (calidad) => Math.round(600000 * calidad) });
  let resultado;
  try {
    resultado = await optimizeImageForMeta(archivo('pesada.png'), 1000, maxSizeBytes);
  } finally {
    env.restore();
  }

  assert.ok(env.toBlobCalls.length > 1);
  for (const llamada of env.toBlobCalls) assert.equal(llamada.formato, 'image/webp');
  for (let i = 1; i < env.toBlobCalls.length; i += 1) {
    assert.ok(env.toBlobCalls[i].calidad < env.toBlobCalls[i - 1].calidad);
  }
  assert.ok(resultado.sizeBytes <= maxSizeBytes);
  assert.equal(resultado.isOptimized, true);
  assert.equal(resultado.tamano, `${kb(resultado.sizeBytes)} (1:1 WebP)`);
});

test('Se detiene en la calidad mínima 0.6 aunque no alcance el peso objetivo', async () => {
  const env = installFakeDom({ sizeFor: () => 900 * 1024 });
  let resultado;
  try {
    resultado = await optimizeImageForMeta(archivo('pesada.png'), 1000, 1024);
  } finally {
    env.restore();
  }

  const ultima = env.toBlobCalls[env.toBlobCalls.length - 1].calidad;
  assert.ok(Math.abs(ultima - 0.6) < 1e-9, `calidad final inesperada: ${ultima}`);
  assert.ok(resultado.sizeBytes > 1024);
  assert.equal(resultado.isOptimized, true);
});

test('Entrega el archivo original cuando falla la carga de la imagen', async () => {
  const original = archivo('plano.png', 204800);

  const resultado = await conDomFalso({ failLoad: true }, () => optimizeImageForMeta(original));

  assert.equal(resultado.file, original);
  assert.equal(resultado.isOptimized, false);
  assert.equal(resultado.nombre, 'plano.png');
  assert.equal(resultado.tamano, '200.0 KB');
  assert.equal(resultado.sizeBytes, 204800);
  assert.equal(resultado.width, 800);
  assert.equal(resultado.height, 800);
});

test('Entrega el archivo original cuando el lienzo no produce ningún blob', async () => {
  const original = archivo('plano.png', 102400);

  const resultado = await conDomFalso({ width: 500, height: 500, sizeFor: () => null }, () =>
    optimizeImageForMeta(original),
  );

  assert.equal(resultado.file, original);
  assert.equal(resultado.isOptimized, false);
  assert.equal(resultado.sizeBytes, 102400);
  assert.equal(resultado.tamano, '100.0 KB');
  assert.equal(resultado.width, 800);
  assert.equal(resultado.height, 800);
  // La primera URL corresponde a la imagen cargada y la segunda al respaldo.
  assert.equal(resultado.preview, 'blob:mock/2');
});

test('Devuelve el valor de entrada cuando no se puede crear la URL del objeto', async () => {
  const entrada = { name: 'plano.png', size: 204800 };

  const resultado = await conDomFalso({ realBlobsOnly: true }, () => optimizeImageForMeta(entrada));

  assert.equal(resultado.file, entrada);
  assert.equal(resultado.isOptimized, false);
  assert.equal(resultado.nombre, 'plano.png');
  assert.equal(resultado.tamano, '200.0 KB');
  assert.equal(resultado.sizeBytes, 204800);
  assert.equal(resultado.preview, String(entrada));
  assert.equal(resultado.width, 800);
});

test('Renombra el archivo a .webp conservando el nombre base', async () => {
  const casos = [
    ['catalogo.final.png', 'catalogo.final.webp'],
    ['sin-extension', 'sin-extension.webp'],
    ['ruta/con.puntos.png', 'ruta/con.puntos.webp'],
    ['', 'producto.webp'],
  ];

  for (const [nombre, esperado] of casos) {
    const resultado = await conDomFalso({ sizeFor: () => 100 * 1024 }, () =>
      optimizeImageForMeta(archivo(nombre)),
    );
    assert.equal(resultado.nombre, esperado, nombre);
  }
});

test('No modifica el archivo original recibido', async () => {
  const original = archivo('foto.png', 300000);

  const resultado = await conDomFalso({ sizeFor: () => 100 * 1024 }, () => optimizeImageForMeta(original));

  assert.equal(original.name, 'foto.png');
  assert.equal(original.size, 300000);
  assert.equal(original.type, 'image/png');
  assert.notEqual(resultado.file, original);
});

