import test from 'node:test';
import assert from 'node:assert/strict';
import { getFileExtensionIcon, getActivityIcon, getEventIcon } from './get-icons.js';

test('getFileExtensionIcon mapea las extensiones soportadas', () => {
  const casos = [
    ['archivo.fig', 'bxl:figma'],
    ['manual.docs', 'iconamoon:file-light'],
    ['paquete.zip', 'bxs:file-archive'],
    ['contrato.pdf', 'bxs:file-pdf'],
    ['foto.jpg', 'bx-images'],
    ['foto.jpeg', 'bx-images'],
    ['grafico.png', 'bx-images'],
  ];

  for (const [nombre, icono] of casos) {
    assert.equal(getFileExtensionIcon(nombre), icono, nombre);
  }
});

test('getFileExtensionIcon usa el icono genérico para extensiones desconocidas', () => {
  for (const nombre of ['notas.txt', 'datos.csv', 'script.js', 'sin-extension', 'archivo.']) {
    assert.equal(getFileExtensionIcon(nombre), 'bxs:file', nombre);
  }
});

test('getFileExtensionIcon solo considera el último segmento tras el punto', () => {
  assert.equal(getFileExtensionIcon('carpeta.tar.png'), 'bx-images');
  assert.equal(getFileExtensionIcon('carpeta.tar.gz'), 'bxs:file');
  assert.equal(getFileExtensionIcon('informe.final.pdf'), 'bxs:file-pdf');
});

test('getFileExtensionIcon distingue mayúsculas de la extensión', () => {
  assert.equal(getFileExtensionIcon('contrato.PDF'), 'bxs:file');
  assert.equal(getFileExtensionIcon('figura.FIG'), 'bxs:file');
});

test('getActivityIcon diferencia tareas, diseños y cualquier otro tipo', () => {
  assert.equal(getActivityIcon('task'), 'iconamoon:folder-check-duotone');
  assert.equal(getActivityIcon('design'), 'iconamoon:check-circle-1-duotone');
  for (const tipo of ['meeting', '', undefined, null]) {
    assert.equal(getActivityIcon(tipo), 'iconamoon:certificate-badge-duotone');
  }
});

test('getEventIcon diferencia celebraciones, encuentros y el valor por defecto', () => {
  assert.equal(getEventIcon('celebration'), 'bx:cake');
  assert.equal(getEventIcon('togetherness'), 'bx:heart');
  for (const tipo of ['reunion', '', undefined, null]) {
    assert.equal(getEventIcon(tipo), 'bx:bookmark');
  }
});
