import { useEffect, useState } from 'react';
import inventarioService from '@/services/inventarioService';

const firma = ids => [...ids].sort((a, b) => a - b).join(',');

export default function useOpcionesExistencia(producto, show) {
  const id = show && producto ? producto.id || producto.producto_id : null;
  const [peticion, setPeticion] = useState(0);
  const [resultado, setResultado] = useState(null);
  const [elegidos, setElegidos] = useState({});

  useEffect(() => {
    let vigente = true;
    setResultado(null);
    setElegidos({});
    if (id) {
      inventarioService.getOpcionesExistencia(id).then(data => {
        if (vigente) setResultado({ id, data });
      }).catch(() => {
        if (vigente) setResultado({ id, error: true });
      });
    }
    return () => { vigente = false; };
  }, [id, peticion]);

  const actual = resultado?.id === id ? resultado : null;
  const opciones = actual?.data;
  const atributos = opciones?.asignados && Array.isArray(opciones.atributos) ? opciones.atributos : [];
  const grupos = atributos.filter(g => g.genera_variante !== false);
  const completo = grupos.length > 0 && grupos.every(g => elegidos[g.id]);
  const componentes = completo ? grupos.map(g => elegidos[g.id]) : [];
  const variante = completo ? opciones.variantes?.find(v => firma(v.componentes) === firma(componentes)) : null;

  return {
    cargando: Boolean(id && !actual),
    error: actual?.error,
    recargar: () => setPeticion(n => n + 1),
    atributos, grupos, elegidos, completo, componentes,
    elegir: (grupo, valor) => setElegidos(prev => ({ ...prev, [grupo]: valor })),
    varianteId: variante?.id || null,
  };
}
