import test from 'node:test';
import assert from 'node:assert/strict';
import { localizeProductQuill } from './productQuillLocale.js';

/**
 * `productQuillLocale.js` solo manipula el DOM que recibe por parámetro, por lo que se
 * puede importar y probar en Node puro con dobles mínimos de los nodos de Quill.
 */
const nodo = (clases = [], valor = '') => {
  const atributos = {};
  return {
    value: valor,
    dataset: { value: valor },
    atributos,
    classList: { contains: (nombre) => clases.includes(nombre) },
    setAttribute(nombre, texto) {
      atributos[nombre] = String(texto);
    },
    getAttribute: (nombre) => (nombre in atributos ? atributos[nombre] : null),
  };
};

const pickerDe = (formato, valorEtiqueta, valoresOpciones, opciones = {}) => {
  const { hermanoSelect = true } = opciones;
  const label = nodo([], valorEtiqueta);
  const items = valoresOpciones.map((valor) => nodo([], valor));
  const picker = nodo(['ql-picker', `ql-${formato}`]);
  picker.querySelector = (selector) => (selector === '.ql-picker-label' ? label : null);
  picker.querySelectorAll = (selector) => (selector === '.ql-picker-item' ? items : []);

  const hermano = nodo();
  hermano.matches = (selector) => hermanoSelect && selector === 'select';
  picker.nextElementSibling = hermano;

  return { picker, label, items, hermano };
};

const toolbarCon = ({ botones = [], pickers = [] } = {}) => {
  const toolbar = nodo();
  toolbar.querySelectorAll = (selector) => {
    if (selector === 'button') return botones;
    if (selector === '.ql-picker') return pickers.map((entrada) => entrada.picker);
    throw new Error(`Selector inesperado: ${selector}`);
  };
  return toolbar;
};

const tooltipDe = ({ editando = false, modo = 'link', conInput = true, conPreview = true } = {}) => {
  const tooltip = nodo(editando ? ['ql-editing'] : []);
  tooltip.dataset.mode = modo;
  const elementos = {
    input: conInput ? nodo() : null,
    '.ql-action': nodo(),
    '.ql-remove': nodo(),
    '.ql-preview': conPreview ? nodo() : null,
  };
  tooltip.querySelector = (selector) => elementos[selector] ?? null;
  return { tooltip, elementos };
};

test('Etiqueta la barra de herramientas completa', () => {
  const toolbar = toolbarCon();

  localizeProductQuill(toolbar, null);

  assert.equal(toolbar.atributos['aria-label'], 'Herramientas de formato de la descripción');
  assert.equal(toolbar.atributos.title, 'Herramientas de formato de la descripción');
});

test('Traduce cada botón de formato según su clase de Quill', () => {
  const casos = [
    ['bold', 'Negrita'],
    ['italic', 'Cursiva'],
    ['underline', 'Subrayado'],
    ['strike', 'Tachado'],
    ['blockquote', 'Cita'],
    ['code-block', 'Bloque de código'],
    ['clean', 'Quitar formato'],
    ['link', 'Insertar enlace'],
    ['image', 'Insertar imagen'],
    ['video', 'Insertar vídeo'],
    ['formula', 'Insertar fórmula'],
  ];
  const botones = casos.map(([formato]) => nodo([`ql-${formato}`]));

  localizeProductQuill(toolbarCon({ botones }), null);

  casos.forEach(([formato, esperado], indice) => {
    assert.equal(botones[indice].atributos['aria-label'], esperado, formato);
    assert.equal(botones[indice].atributos.title, esperado, formato);
  });
});

test('Traduce los botones con valor como la lista ordenada y con viñetas', () => {
  const botones = [nodo(['ql-list'], 'ordered'), nodo(['ql-list'], 'bullet'), nodo(['ql-list'], 'check')];

  localizeProductQuill(toolbarCon({ botones }), null);

  assert.equal(botones[0].atributos.title, 'Lista numerada');
  assert.equal(botones[1].atributos.title, 'Lista con viñetas');
  assert.equal(botones[2].atributos.title, 'Lista de verificación');
  assert.deepEqual(botones.map((boton) => boton.value), ['ordered', 'bullet', 'check']);
});

test('Deja intactos los botones sin clase de formato reconocida', () => {
  const botones = [nodo(['ql-otro'], 'x'), nodo(['btn', 'btn-primary'], 'y')];

  localizeProductQuill(toolbarCon({ botones }), null);

  for (const boton of botones) {
    assert.deepEqual(boton.atributos, {});
    assert.deepEqual(boton.dataset, { value: boton.value });
  }
});

test('Traduce el selector de encabezado y conserva los valores de cada opción', () => {
  const { picker, label, items, hermano } = pickerDe('header', '', ['', '1', '2', '3']);

  localizeProductQuill(toolbarCon({ pickers: [{ picker }] }), null);

  assert.equal(label.atributos['aria-label'], 'Estilo de párrafo: Texto normal');
  assert.deepEqual(items.map((item) => item.atributos.title), ['Texto normal', 'Encabezado 1', 'Encabezado 2', 'Encabezado 3']);
  assert.deepEqual(items.map((item) => item.dataset.value), ['', '1', '2', '3']);
  assert.equal(hermano.atributos['aria-label'], 'Estilo de párrafo');
  assert.equal(hermano.atributos.title, 'Estilo de párrafo');
});

test('Traduce los selectores de tipografía, tamaño, alineación y lista', () => {
  const casos = [
    ['font', 'monospace', ['serif', 'monospace', 'otro'], ['Con remates', 'Monoespaciada', 'Sin remates']],
    ['size', '', ['small', 'large', 'huge', 'otro'], ['Pequeño', 'Grande', 'Muy grande', 'Normal']],
    ['align', 'left', ['center', 'right', 'justify', 'otro'], ['Centrar', 'Alinear a la derecha', 'Justificar', 'Alinear a la izquierda']],
    ['list', 'bullet', ['ordered', 'bullet', 'check', 'otro'], ['Lista numerada', 'Lista con viñetas', 'Lista de verificación', 'Lista']],
  ];

  for (const [formato, valorEtiqueta, valores, esperados] of casos) {
    const { picker, items } = pickerDe(formato, valorEtiqueta, valores);
    localizeProductQuill(toolbarCon({ pickers: [{ picker }] }), null);
    assert.deepEqual(items.map((item) => item.atributos.title), esperados, formato);
  }
});

test('Traduce sangría, posición del texto y dirección del texto', () => {
  const indent = pickerDe('indent', '+1', ['+1', '-1', '+2']);
  const script = pickerDe('script', 'sub', ['sub', 'super']);
  const direction = pickerDe('direction', 'rtl', ['rtl', 'ltr']);

  localizeProductQuill(toolbarCon({ pickers: [indent, script, direction] }), null);

  assert.equal(indent.label.atributos['aria-label'], 'Sangría: Aumentar sangría');
  assert.deepEqual(indent.items.map((item) => item.atributos.title), ['Aumentar sangría', 'Reducir sangría', 'Reducir sangría']);
  assert.deepEqual(script.items.map((item) => item.atributos.title), ['Subíndice', 'Superíndice']);
  assert.deepEqual(direction.items.map((item) => item.atributos.title), ['Texto de derecha a izquierda', 'Texto de derecha a izquierda']);
});

test('Traduce los colores de texto y fondo mostrando el valor concreto', () => {
  const color = pickerDe('color', '#ff0000', ['#ff0000', '']);
  const background = pickerDe('background', '', ['#00ff00', '']);

  localizeProductQuill(toolbarCon({ pickers: [color, background] }), null);

  // El selector del picker antepone el nombre del control al nombre a su vez generado por
  // optionLabel, mientras que cada opción queda solo con el nombre generado.
  assert.equal(color.label.atributos['aria-label'], 'Color del texto: Color del texto: #ff0000');
  assert.deepEqual(color.items.map((item) => item.atributos.title), ['Color del texto: #ff0000', 'Color del texto: Predeterminado']);
  assert.equal(background.label.atributos['aria-label'], 'Color de fondo: Color de fondo: Predeterminado');
  assert.deepEqual(background.items.map((item) => item.atributos.title), ['Color de fondo: #00ff00', 'Color de fondo: Predeterminado']);
});

test('No etiqueta el hermano select cuando el hermano no coincide', () => {
  const { picker, hermano } = pickerDe('header', '', ['1'], { hermanoSelect: false });

  localizeProductQuill(toolbarCon({ pickers: [{ picker }] }), null);

  assert.deepEqual(hermano.atributos, {});
});

test('Ignora los contenedores de picker sin formato reconocido', () => {
  const { picker, label, items } = pickerDe('desconocido', 'x', ['1']);

  localizeProductQuill(toolbarCon({ pickers: [{ picker }] }), null);

  assert.deepEqual(label.atributos, {});
  assert.deepEqual(items[0].atributos, {});
});

test('El enlace distingue editar de guardar y publica la dirección de ejemplo', () => {
  for (const editando of [false, true]) {
    const { tooltip, elementos } = tooltipDe({ editando });

    localizeProductQuill(null, tooltip);

    const esperado = editando ? 'Guardar' : 'Editar enlace';
    assert.equal(elementos['.ql-action'].atributos['aria-label'], esperado);
    assert.equal(elementos['.ql-action'].atributos.title, esperado);
    assert.equal(elementos['.ql-remove'].atributos['aria-label'], 'Eliminar enlace');
    assert.equal(elementos['.ql-remove'].atributos.title, 'Eliminar enlace');
    assert.equal(elementos['.ql-preview'].atributos.title, 'Abrir enlace en una pestaña nueva');

    for (const elemento of [elementos['.ql-action'], elementos['.ql-remove']]) {
      assert.equal(elemento.atributos.role, 'button');
      assert.equal(elemento.atributos.tabindex, '0');
    }

    assert.equal(elementos.input.atributos['aria-label'], 'Dirección del enlace');
    assert.equal(elementos.input.atributos.placeholder, 'https://ejemplo.com');
    assert.equal(elementos.input.atributos['data-link'], 'https://ejemplo.com');
    assert.equal(elementos.input.atributos['data-video'], 'URL del vídeo');
  }
});

test('Los modos de vídeo y fórmula conservan sus identificadores y textos', () => {
  const esperados = {
    video: ['URL del vídeo', 'URL del vídeo'],
    formula: ['Fórmula', 'e=mc^2'],
  };

  for (const [modo, [ariaLabel, placeholder]] of Object.entries(esperados)) {
    const { tooltip, elementos } = tooltipDe({ modo, editando: true });

    localizeProductQuill(null, tooltip);

    assert.equal(tooltip.dataset.mode, modo);
    assert.equal(elementos.input.atributos['aria-label'], ariaLabel);
    assert.equal(elementos.input.atributos.placeholder, placeholder);
  }
});

test('Un modo desconocido cae en los textos de enlace sin alterar el dataset', () => {
  const { tooltip, elementos } = tooltipDe({ modo: 'desconocido' });

  localizeProductQuill(null, tooltip);

  assert.equal(tooltip.dataset.mode, 'desconocido');
  assert.equal(elementos.input.atributos['aria-label'], 'Dirección del enlace');
  assert.equal(elementos.input.atributos.placeholder, 'https://ejemplo.com');
});

test('No falla cuando faltan el input, la vista previa o los propios contenedores', () => {
  const { tooltip, elementos } = tooltipDe({ conInput: false, conPreview: false });

  assert.doesNotThrow(() => localizeProductQuill(null, tooltip));
  assert.equal(elementos['.ql-action'].atributos.role, 'button');
  assert.equal(elementos['.ql-action'].atributos.tabindex, '0');
  assert.doesNotThrow(() => localizeProductQuill(null, null));
  assert.doesNotThrow(() => localizeProductQuill());
});
