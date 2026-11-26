import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMetaCompliance } from './metaPolicyValidator.js';

const palabras = (resultado) => resultado.warnings.map((advertencia) => advertencia.word);
const tipos = (resultado) => resultado.warnings.map((advertencia) => advertencia.type);

test('Un producto sin patrones de riesgo se marca como limpio', () => {
  const resultado = checkMetaCompliance('Taladro percutor 20V', 'Herramienta profesional para mampostería y madera.');

  assert.equal(resultado.isClean, true);
  assert.deepEqual(resultado.warnings, []);
});

test('Detecta títulos y descripciones vacíos como contenido limpio', () => {
  const resultados = [checkMetaCompliance(), checkMetaCompliance('', ''), checkMetaCompliance(undefined, undefined)];

  for (const resultado of resultados) {
    assert.equal(resultado.isClean, true);
    assert.deepEqual(resultado.warnings, []);
  }
});

test('Reconoce cada palabra o patrón de riesgo con su palabra clave', () => {
  const casos = [
    ['Camiseta réplica', 'réplica'],
    ['Zapatos copia exacta', 'copia exacta'],
    ['Bolso de imitación', 'imitación'],
    ['Reloj clon', 'clon'],
    ['Producto de falsificación', 'falsificación'],
    ['Envase con acido muriatico', 'ácido muriático'],
    ['Frasco de veneno', 'veneno'],
    ['Pesticida agrícola', 'pesticida'],
    ['Plaguicida agrícola', 'plaguicida'],
    ['Paquete de pólvora', 'pólvora'],
    ['Detonador fulminante', 'fulminante'],
    ['Caja de munición', 'munición'],
    ['Pistola de fuego', 'pistola de fuego'],
    ['Paquete de cigarrillo', 'cigarrillo'],
    ['Kit vapeador', 'vapeador'],
    ['Aceite de cannabis', 'cannabis/CBD'],
    ['No vendemos droga', 'droga'],
  ];

  for (const [texto, esperado] of casos) {
    const resultado = checkMetaCompliance(texto, '');
    assert.equal(resultado.isClean, false, texto);
    assert.deepEqual(palabras(resultado), [esperado], texto);
    assert.deepEqual(tipos(resultado), ['risk_word'], texto);
  }
});

test('Ignora diferencias de mayúsculas y de tildes en las palabras de riesgo', () => {
  const casos = [
    ['IMITACION importada', 'imitación'],
    ['acido muriatico', 'ácido muriático'],
    ['POLVORA negra', 'pólvora'],
    ['Municion de salva', 'munición'],
    ['VAPE desechable', 'vapeador'],
  ];

  for (const [texto, esperado] of casos) {
    assert.deepEqual(palabras(checkMetaCompliance(texto, '')), [esperado], texto);
  }
});

test('El patrón de ácido muriático solo coincide con la variante sin tilde inicial', () => {
  // Comportamiento actual: el límite de palabra (\b) no reconoce la vocal acentuada
  // como carácter de palabra, así que la variante tildada no activa la advertencia.
  assert.deepEqual(palabras(checkMetaCompliance('Envase con acido muriatico', '')), ['ácido muriático']);
  assert.equal(checkMetaCompliance('Envase con ácido muriático', '').isClean, true);
});

test('Solo detecta palabras completas cuando el patrón exige límite final', () => {
  assert.equal(checkMetaCompliance('Instrucciones para clonar el tono', '').isClean, true);
  assert.equal(checkMetaCompliance('Caja de cigarrillos', '').isClean, true);
  assert.deepEqual(palabras(checkMetaCompliance('Caja de cigarrillo', '')), ['cigarrillo']);
});

test('Revisa el riesgo tanto en el título como en la descripción', () => {
  const resultado = checkMetaCompliance('Taladro profesional', 'Replica certificada del modelo original');

  assert.deepEqual(palabras(resultado), ['réplica']);
  assert.equal(resultado.isClean, false);
});

test('Marca el título completamente en mayúsculas sostenidas', () => {
  const resultado = checkMetaCompliance('TALADRO PERCUTOR', 'Herramienta de trabajo pesado.');

  assert.equal(resultado.isClean, false);
  assert.deepEqual(palabras(resultado), ['MAYÚSCULAS']);
  assert.deepEqual(tipos(resultado), ['all_caps']);
  assert.match(resultado.warnings[0].message, /MAYÚSCULAS/);
});

test('No marca títulos cortos, en minúsculas ni con capitalización normal', () => {
  const casos = ['ABC', 'MAX 20', 'Taladro Percutor', 'taladro percutor', 'tal', 'Maximo'];

  for (const titulo of casos) {
    assert.equal(checkMetaCompliance(titulo, '').isClean, true, titulo);
  }
});

test('El umbral de mayúsculas ignora signos, números y espacios del título', () => {
  const resultado = checkMetaCompliance('TALADRO_20V MAX!', '');

  assert.deepEqual(tipos(resultado), ['all_caps']);
  assert.deepEqual(palabras(resultado), ['MAYÚSCULAS']);
});

test('Detecta enlaces con http, https o www en la descripción', () => {
  const casos = [
    'Compra en http://tienda.com',
    'Compra en https://tienda.com/producto',
    'Visita www.tienda.com',
    'Visita HTTPS://TIENDA.COM',
  ];

  for (const descripcion of casos) {
    const resultado = checkMetaCompliance('Taladro', descripcion);
    assert.deepEqual(tipos(resultado), ['links'], descripcion);
    assert.deepEqual(palabras(resultado), ['Enlace web'], descripcion);
  }
});

test('Un correo sin enlace web no activa la advertencia de enlaces', () => {
  assert.equal(checkMetaCompliance('Taladro', 'Escríbenos a ventas@tienda.com').isClean, true);
  assert.equal(checkMetaCompliance('Taladro', 'Dominio tienda.com').isClean, true);
});

test('El enlace solo se evalúa en la descripción, no en el título', () => {
  assert.equal(checkMetaCompliance('Taladro https://tienda.com', 'Herramienta profesional.').isClean, true);
});

test('Acumula todas las advertencias del producto con motivos en español', () => {
  const resultado = checkMetaCompliance(
    'REPLICA TALADRO 20V',
    'Incluye pólvora y veneno. Más información en https://tienda.com',
  );

  assert.equal(resultado.isClean, false);
  assert.deepEqual(tipos(resultado), ['risk_word', 'risk_word', 'risk_word', 'all_caps', 'links']);
  assert.deepEqual(palabras(resultado), ['réplica', 'veneno', 'pólvora', 'MAYÚSCULAS', 'Enlace web']);

  for (const advertencia of resultado.warnings) {
    assert.equal(typeof advertencia.type, 'string');
    assert.ok(advertencia.type.length > 0);
    assert.equal(typeof advertencia.word, 'string');
    assert.ok(advertencia.word.length > 0);
    assert.equal(typeof advertencia.reason, 'string');
    assert.ok(advertencia.reason.length > 0);
    assert.equal(typeof advertencia.message, 'string');
    assert.ok(advertencia.message.length > 0);
    assert.doesNotMatch(advertencia.message, /Error|Warning|Please|The word/i);
  }
});

test('Cada advertencia menciona la palabra detectada y su motivo', () => {
  const resultado = checkMetaCompliance('Reloj clon', 'Producto tipo réplica');

  for (const advertencia of resultado.warnings) {
    assert.match(advertencia.message, new RegExp(advertencia.word));
    assert.ok(advertencia.message.includes(advertencia.reason));
  }
});
