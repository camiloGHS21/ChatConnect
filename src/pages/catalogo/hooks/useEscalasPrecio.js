import { useCallback, useEffect, useState } from 'react';
import escalaPrecioService from '@/services/escalaPrecioService';
import productoService from '@/services/productoService';

const dosDigitos = (n) => String(n).padStart(2, '0');

/** ISO → 'YYYY-MM-DD' en hora local para <input type="date">. */
export const aFechaInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;
};

/** La vigencia termina al final del día elegido; empieza al comienzo del suyo. */
export const aIso = (fecha, finDeDia = false) => (fecha ? new Date(`${fecha}T${finDeDia ? '23:59:59' : '00:00:00'}`).toISOString() : null);

export const filaVacia = (listaPrecioId = '') => ({
  lista_precio_id: listaPrecioId, cantidad_minima: '', cantidad_maxima: '', precio: '', fecha_inicio: '', fecha_fin: '', activo: true,
});

const deServidor = (e) => ({
  lista_precio_id: e.lista_precio_id, cantidad_minima: e.cantidad_minima, cantidad_maxima: e.cantidad_maxima ?? '',
  precio: e.precio, fecha_inicio: aFechaInput(e.fecha_inicio), fecha_fin: aFechaInput(e.fecha_fin), activo: e.activo !== false,
});

const haciaServidor = (f) => ({
  lista_precio_id: Number(f.lista_precio_id),
  cantidad_minima: Number(f.cantidad_minima),
  cantidad_maxima: f.cantidad_maxima === '' || f.cantidad_maxima === null ? null : Number(f.cantidad_maxima),
  precio: Number(f.precio),
  moneda: 'COP',
  fecha_inicio: aIso(f.fecha_inicio),
  fecha_fin: aIso(f.fecha_fin, true),
  activo: f.activo,
});

export const mensajeApi = (error, porDefecto) => {
  const data = error?.response?.data;
  const m = data?.error || data?.message;
  return Array.isArray(m) ? m.join(', ') : typeof m === 'string' && m ? m : porDefecto;
};

/** Carga, edita y guarda las escalas de precio de un producto, y calcula el precio aplicable. */
export const useEscalasPrecio = (productoId) => {
  const [filas, setFilas] = useState([]);
  const [listas, setListas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    let activo = true;
    Promise.all([escalaPrecioService.listar(productoId), productoService.getCatalogos()])
      .then(([escalas, catalogos]) => {
        if (!activo) return;
        setFilas((escalas || []).map(deServidor));
        setListas(catalogos?.listasPrecios || []);
      })
      .catch((e) => activo && setError(mensajeApi(e, 'No se pudieron cargar las escalas de precio.')))
      .finally(() => activo && setCargando(false));
    return () => { activo = false; };
  }, [productoId]);

  const cambiar = useCallback((i, campo, valor) => {
    setGuardado(false);
    setFilas((prev) => prev.map((f, idx) => (idx === i ? { ...f, [campo]: valor } : f)));
  }, []);
  const agregar = useCallback(() => { setGuardado(false); setFilas((prev) => [...prev, filaVacia(listas[0]?.id ?? '')]); }, [listas]);
  const quitar = useCallback((i) => { setGuardado(false); setFilas((prev) => prev.filter((_, idx) => idx !== i)); }, []);

  const guardar = async () => {
    setError('');
    setGuardando(true);
    try {
      const nuevas = await escalaPrecioService.guardar(productoId, filas.map(haciaServidor));
      setFilas(nuevas.map(deServidor));
      setGuardado(true);
      return true;
    } catch (e) {
      setError(mensajeApi(e, 'No se pudieron guardar las escalas.'));
      return false;
    } finally {
      setGuardando(false);
    }
  };

  return { filas, listas, cargando, guardando, error, guardado, cambiar, agregar, quitar, guardar };
};
