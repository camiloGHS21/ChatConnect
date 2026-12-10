/**
 * Tablas "apilables": en pantallas de teléfono cada fila se muestra como una tarjeta
 * (ver `pages/_responsive.scss`). Para eso cada celda necesita su etiqueta (`data-label`)
 * y su tipo (`data-cell`), que se toman del encabezado de la tabla.
 *
 * - `title`: primera celda, es el encabezado de la tarjeta (si la primera columna es solo `#`,
 *   esa celda es `index`, se oculta, y el título es la siguiente).
 * - `actions`: columna de acciones, va al pie de la tarjeta sin etiqueta.
 * - `full`: celda que abarca varias columnas (estado vacío), ocupa todo el ancho.
 * - `field`: el resto; se muestra con su etiqueta encima.
 * En tablet la columna de acciones (`data-actions`) queda fija a la derecha.
 * Una tabla con la clase `no-stack`, o con menos de MIN_COLUMNS columnas, no se apila.
 */
export const MIN_COLUMNS = 4;
const INDICE = /^(#|n[º°]\.?)$/i;
const ACCIONES = /^(acci[oó]n(es)?|ajuste|agregar|opciones)$/i;

const textoDe = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
const poner = (el, nombre, valor) => {
  if (el.getAttribute(nombre) !== valor) el.setAttribute(nombre, valor);
};

export function etiquetarTabla(table) {
  const cabecera = table.tHead?.rows[table.tHead.rows.length - 1];
  const etiquetas = [];
  if (cabecera && !table.classList.contains('no-stack')) {
    for (const th of cabecera.cells) {
      for (let i = 0; i < (th.colSpan || 1); i += 1) etiquetas.push(textoDe(th));
    }
  }
  if (etiquetas.length < MIN_COLUMNS) {
    table.removeAttribute('data-stack');
    table.removeAttribute('data-actions');
    return false;
  }
  poner(table, 'data-stack', '1');
  // Una primera columna solo de numeración (#) no sirve de título: el título es la siguiente.
  const primera = INDICE.test(etiquetas[0]) ? 1 : 0;
  const ultima = etiquetas[etiquetas.length - 1];
  if (ACCIONES.test(ultima)) poner(table, 'data-actions', '1');
  else table.removeAttribute('data-actions');

  for (const cuerpo of table.tBodies) {
    for (const fila of cuerpo.rows) {
      let columna = 0;
      for (const celda of fila.cells) {
        const inicio = columna;
        const ancho = celda.colSpan || 1;
        columna += ancho;
        const etiqueta = ancho > 1 ? '' : etiquetas[inicio] ?? '';
        let tipo = 'field';
        if (ancho > 1) tipo = 'full';
        else if (inicio < primera) tipo = 'index';
        else if (inicio === primera) tipo = 'title';
        else if (ACCIONES.test(etiqueta) || (etiqueta === '' && inicio === etiquetas.length - 1)) tipo = 'actions';
        poner(celda, 'data-cell', tipo);
        poner(celda, 'data-label', tipo === 'field' ? etiqueta : '');
      }
    }
  }
  return true;
}

export function etiquetarTablas(root = document) {
  root.querySelectorAll('table').forEach(etiquetarTabla);
}
