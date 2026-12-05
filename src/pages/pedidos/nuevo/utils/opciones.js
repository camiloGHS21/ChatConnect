/** Reglas de atributos y variantes en la pantalla de venta. El backend las vuelve a validar. */
import { normalizar } from './ventaCalculo.js';

export const tieneOpciones = (p) => Boolean(p.atributos?.length || p.variantes?.length);

export function stockDisponible(producto, variante) {
  if (!producto.maneja_inventario) return Number.MAX_SAFE_INTEGER;
  const propio = variante && producto.stock_por_variante ? variante.disponible : producto.disponible;
  return Math.max(0, propio || 0);
}

/** Líneas que comparten la misma existencia: la variante si lleva stock propio, o el producto. */
export const bolsaStock = (producto, variante) =>
  variante && producto.stock_por_variante ? `v${variante.id}` : `p${producto.id}`;

export const claveLinea = (productoId, varianteId, componentes = []) =>
  `${productoId}|${varianteId || ''}|${[...componentes].sort((a, b) => a - b).join(',')}`;

const compatible = (variante, componentes) => componentes.every((id) => variante.componentes.includes(id));

const componentesDeVariante = (producto) => new Set((producto.variantes || []).flatMap((v) => v.componentes));

/** Si las variantes no se describen con los atributos, hay que elegirlas directamente por su código. */
export function variantesSinAtributos(producto) {
  if (!producto.variantes?.length) return false;
  const visibles = new Set((producto.atributos || []).flatMap((a) => a.componentes.map((c) => c.id)));
  return producto.variantes.some((v) => !v.componentes.length || v.componentes.some((id) => !visibles.has(id)));
}

export function varianteElegida(producto, seleccion, varianteId = null) {
  if (!producto.variantes?.length) return null;
  if (variantesSinAtributos(producto)) return producto.variantes.find((v) => v.id === varianteId) || null;
  return producto.variantes.find((v) => v.componentes.every((id) => seleccion.includes(id))) || null;
}

/** Una opción de variante está disponible si existe con stock una combinación que la incluya. */
export function opcionDisponible(producto, seleccion, atributo, componenteId) {
  if (!componentesDeVariante(producto).has(componenteId)) return true;
  const deVariante = componentesDeVariante(producto);
  const hermanos = new Set(atributo.componentes.map((c) => c.id));
  const otros = seleccion.filter((id) => !hermanos.has(id) && deVariante.has(id));
  return producto.variantes.some(
    (v) => compatible(v, [componenteId, ...otros]) && stockDisponible(producto, v) > 0,
  );
}

export function alternarOpcion(producto, seleccion, atributo, componenteId) {
  if (seleccion.includes(componenteId)) return seleccion.filter((id) => id !== componenteId);
  if (atributo.multiple) return [...seleccion, componenteId];
  const hermanos = new Set(atributo.componentes.map((c) => c.id));
  const nueva = [...seleccion.filter((id) => !hermanos.has(id)), componenteId];
  const deVariante = componentesDeVariante(producto);
  if (!deVariante.has(componenteId)) return nueva;
  const exigidos = nueva.filter((id) => deVariante.has(id));
  if (producto.variantes.some((v) => compatible(v, exigidos))) return nueva;
  // La combinación no existe: se conserva lo recién elegido y se sueltan las otras opciones de variante.
  return nueva.filter((id) => id === componenteId || !deVariante.has(id));
}

export function faltantes(producto, seleccion, variante) {
  const pendientes = (producto.atributos || [])
    .filter((a) => a.obligatorio && !a.componentes.some((c) => seleccion.includes(c.id) || variante?.componentes.includes(c.id)))
    .map((a) => a.nombre);
  if (producto.variantes?.length && !variante && !pendientes.length) pendientes.push('la variante');
  return pendientes;
}

/** Selección de partida: la variante escaneada o, si un atributo obligatorio tiene una sola opción, esa. */
export function seleccionInicial(producto, variante = null) {
  const unicas = (producto.atributos || [])
    .filter((a) => a.obligatorio && a.componentes.length === 1)
    .map((a) => a.componentes[0].id);
  return [...new Set([...unicas, ...(variante?.componentes || [])])];
}

export function describirOpciones(producto, variante, componentes = []) {
  const nombres = (producto.atributos || [])
    .flatMap((a) => a.componentes)
    .filter((c) => componentes.includes(c.id) || variante?.componentes.includes(c.id))
    .map((c) => c.nombre);
  if (!nombres.length && variante) nombres.push(variante.sku || variante.referencia || `Variante ${variante.id}`);
  return nombres.join(' · ');
}

export function varianteDeCodigo(producto, texto) {
  const termino = normalizar(texto);
  if (!termino) return null;
  return (producto.variantes || []).find((v) => [v.sku, v.codigo_barras, v.referencia].some((c) => normalizar(c) === termino)) || null;
}
