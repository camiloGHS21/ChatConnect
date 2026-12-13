import { useCallback, useEffect, useState } from 'react';
import inventarioService from '@/services/inventarioService';

const firma = (ids) => [...ids].sort((a, b) => a - b).join(',');

/** Atributos (talla, color…) que se eligen al agregar existencias y la variante que resultan. */
export default function useOpcionesExistencia(producto, show) {
  const [opciones, setOpciones] = useState(null);
  const [atributoId, setAtributoId] = useState('');
  const [elegidos, setElegidos] = useState({});
  const id = show && producto ? producto.id || producto.producto_id : null;

  const cargar = useCallback(async (productoId) => {
    try {
      const data = await inventarioService.getOpcionesExistencia(productoId);
      setOpciones(Array.isArray(data?.atributos) ? data : null);
    } catch {
      // Sin esta información se ajusta como siempre: stock general o la lista de variantes.
      setOpciones(null);
    }
  }, []);

  useEffect(() => {
    setOpciones(null);
    setAtributoId('');
    setElegidos({});
    if (id) cargar(id);
  }, [id, cargar]);

  const atributos = opciones?.atributos || [];
  const asignados = Boolean(opciones?.asignados);
  const grupos = asignados ? atributos : atributos.filter((a) => String(a.id) === atributoId);
  const completo = grupos.length > 0 && grupos.every((g) => elegidos[g.id]);
  const componentes = completo ? grupos.map((g) => elegidos[g.id]) : [];
  const variante = completo ? (opciones.variantes || []).find((v) => firma(v.componentes) === firma(componentes)) : null;

  return {
    disponibles: opciones !== null,
    asignados,
    atributos,
    grupos,
    atributoId,
    elegirAtributo: (valor) => {
      setAtributoId(valor);
      setElegidos({});
    },
    elegidos,
    elegir: (grupo, componenteId) => setElegidos((previo) => ({ ...previo, [grupo]: componenteId })),
    completo,
    componentes,
    varianteId: variante?.id || null,
    recargar: () => cargar(id),
  };
}
