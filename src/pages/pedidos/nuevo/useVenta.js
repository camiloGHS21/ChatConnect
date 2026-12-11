import { useState } from 'react';
import pedidoService from '@/services/pedidoService';
import { useNotificationContext } from '@/context/useNotificationContext';
import { calcularTotales } from './utils/ventaCalculo';
import { bolsaStock, claveLinea, describirOpciones, stockDisponible } from './utils/opciones';

/** Estado de la venta actual (líneas, cliente, descuento, nota) y su guardado como pedido. */
export default function useVenta({ productos, onGuardado }) {
  const { showNotification } = useNotificationContext();
  const [items, setItems] = useState([]);
  const [cliente, setCliente] = useState(null);
  const [descuento, setDescuento] = useState(0);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [ultima, setUltima] = useState(null);
  const [exito, setExito] = useState(null);
  const [ventas, setVentas] = useState(0);
  /** Pedido que se está editando (borrador o confirmado) y las unidades que ya tiene reservadas. */
  const [editando, setEditando] = useState(null);

  const resolver = (item) => {
    const producto = productos.find((p) => p.id === item.id);
    if (!producto) return null;
    const variante = producto.variantes?.find((v) => v.id === item.varianteId) || null;
    return {
      ...item,
      producto,
      variante,
      precio: variante ? variante.precio : producto.precio,
      detalle: describirOpciones(producto, variante, item.componentes),
    };
  };
  const lineas = items.map(resolver).filter(Boolean);

  const disponiblePara = (producto, variante, clave) => {
    const bolsa = bolsaStock(producto, variante);
    const usado = lineas
      .filter((l) => l.key !== clave && bolsaStock(l.producto, l.variante) === bolsa)
      .reduce((s, l) => s + l.cantidad, 0);
    const propio = editando?.reservadas[bolsa] || 0;
    return Math.max(0, stockDisponible(producto, variante) + propio - usado);
  };

  const limitar = (producto, variante, clave, cantidad) => {
    const maximo = disponiblePara(producto, variante, clave);
    if (cantidad > maximo) {
      showNotification({ title: 'Sin más stock', message: `Solo quedan ${stockDisponible(producto, variante)} und de ${producto.nombre}.`, variant: 'warning', delay: 3000 });
    }
    return Math.min(cantidad, maximo);
  };

  const marcar = (key) => setUltima((u) => ({ key, vez: (u?.vez || 0) + 1 }));

  const agregar = (producto, { variante = null, componentes = [], cantidad = 1 } = {}) => {
    const key = claveLinea(producto.id, variante?.id, componentes);
    const actual = items.find((i) => i.key === key)?.cantidad || 0;
    const final = limitar(producto, variante, key, actual + cantidad);
    if (final <= actual) return;
    setItems((prev) =>
      prev.some((i) => i.key === key)
        ? prev.map((i) => (i.key === key ? { ...i, cantidad: final } : i))
        : [...prev, { key, id: producto.id, varianteId: variante?.id || null, componentes, cantidad: final }],
    );
    marcar(key);
  };

  const fijarCantidad = (linea, cantidad) => {
    const final = cantidad > linea.cantidad ? limitar(linea.producto, linea.variante, linea.key, cantidad) : cantidad;
    setItems((prev) =>
      final <= 0 ? prev.filter((i) => i.key !== linea.key) : prev.map((i) => (i.key === linea.key ? { ...i, cantidad: final } : i)),
    );
    if (final > linea.cantidad) marcar(linea.key);
  };

  const vaciar = () => {
    setItems([]);
    setDescuento(0);
    setNota('');
    setUltima(null);
  };

  const totales = calcularTotales(lineas, descuento);

  /** Carga un pedido existente en la venta; un pedido confirmado ya tiene su stock apartado. */
  const cargarEdicion = (pedido, clienteEncontrado) => {
    const nuevos = pedido.items.map((i) => ({
      key: claveLinea(i.producto_id, i.variante_id, i.componentes),
      id: i.producto_id,
      varianteId: i.variante_id,
      componentes: i.componentes,
      cantidad: i.cantidad,
    }));
    const reservadas = {};
    if (pedido.estado !== 'borrador') {
      nuevos.forEach((item) => {
        const linea = resolver(item);
        if (!linea) return;
        const bolsa = bolsaStock(linea.producto, linea.variante);
        reservadas[bolsa] = (reservadas[bolsa] || 0) + item.cantidad;
      });
    }
    setItems(nuevos);
    setCliente(clienteEncontrado || null);
    setDescuento(Number(pedido.descuento_porcentaje) || 0);
    setNota(pedido.nota || '');
    setUltima(null);
    setEditando({
      id: pedido.id,
      numero: pedido.numero_pedido,
      estado: pedido.estado,
      tipoEntrega: pedido.tipo_entrega,
      direccion: pedido.direccion_entrega,
      reservadas,
    });
  };

  const salirEdicion = () => {
    vaciar();
    setCliente(null);
    setEditando(null);
  };

  const guardar = async ({ estado, tipoEntrega = 'tienda', direccion = '' }) => {
    if (!lineas.length || guardando) return false;
    try {
      setGuardando(true);
      const datos = {
        cliente_id: cliente?.id || null,
        items: lineas.map((l) => ({ producto_id: l.id, cantidad: l.cantidad, variante_id: l.varianteId, componentes: l.componentes })),
        descuento_porcentaje: descuento,
        estado,
        tipo_entrega: tipoEntrega,
        direccion_entrega: direccion,
        nota,
      };
      const pedido = editando ? await pedidoService.actualizarPedido(editando.id, datos) : await pedidoService.crearPedido(datos);
      setVentas(ventas + 1);
      setExito({ numero: pedido?.numero_pedido || '', total: pedido?.total ?? totales.total, estado, editado: Boolean(editando), numeroVenta: ventas + 1 });
      vaciar();
      setCliente(null);
      setEditando(null);
      onGuardado?.();
      return true;
    } catch (err) {
      const detalle = err.response?.data?.message || err.response?.data?.error || err.message;
      showNotification({ title: 'No se pudo guardar el pedido', message: String(detalle), variant: 'danger', delay: 5000 });
      return false;
    } finally {
      setGuardando(false);
    }
  };

  return {
    lineas,
    totales,
    unidades: lineas.reduce((s, l) => s + l.cantidad, 0),
    cliente,
    setCliente,
    descuento,
    setDescuento,
    nota,
    setNota,
    guardando,
    ultima,
    exito,
    cerrarExito: () => setExito(null),
    ventas,
    editando,
    cargarEdicion,
    salirEdicion,
    cantidadDe: (id) => lineas.filter((l) => l.id === id).reduce((s, l) => s + l.cantidad, 0),
    lineaDe: (id) => lineas.find((l) => l.id === id),
    disponiblePara,
    agregar,
    fijarCantidad,
    vaciar,
    guardar,
  };
}
