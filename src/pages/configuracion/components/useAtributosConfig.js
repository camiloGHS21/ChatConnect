import { useState } from 'react';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '@/components/producto/productErrorMessage';

const same = (a, b) => String(a) === String(b);

/** Guarda en la base de datos los cambios de atributos y refleja el resultado en la tabla. */
export default function useAtributosConfig(atributos, onChange) {
  const [error, setError] = useState('');
  const [deletion, setDeletion] = useState(null);

  const update = (id, cambio) => onChange(atributos.map(a => (same(a.id, id) ? cambio(a) : a)));

  const askDelete = (title, itemName, message, remove) => setDeletion({
    show: true,
    title,
    itemName,
    message,
    onHide: () => setDeletion(null),
    onConfirm: async () => {
      setError('');
      try {
        await remove();
      } catch (err) {
        setError(getProductErrorMessage(err, 'No se pudo eliminar.'));
      }
    },
  });

  return {
    error,
    deletion,
    clearError: () => setError(''),
    add: created => onChange([...atributos, {
      id: created.id,
      id_atributo: created.id,
      nombre: created.nombre,
      total_productos: 0,
      componentes: (created.componentes || []).map(c => ({ ...c, id_atributo_componente: c.id })),
    }]),
    rename: (id, nombre) => update(id, a => ({ ...a, nombre })),
    saveOption: (id, option, isEditing) => update(id, a => ({
      ...a,
      componentes: isEditing
        ? a.componentes.map(c => (same(c.id_atributo_componente, option.id_atributo_componente) ? { ...c, ...option } : c))
        : [...a.componentes, option],
    })),
    askDelete: attr => askDelete(
      '¿Eliminar atributo?', attr.nombre,
      'Se eliminará para todos los productos, junto con sus opciones. No se puede deshacer.',
      async () => {
        await productoService.eliminarAtributo(attr.id);
        onChange(atributos.filter(a => !same(a.id, attr.id)));
      },
    ),
    askDeleteOption: (attr, option) => askDelete(
      '¿Eliminar opción?', `${attr.nombre}: ${option.nombre}`,
      'Se eliminará para todos los productos. No se puede deshacer.',
      async () => {
        await productoService.eliminarComponente(option.id_atributo_componente);
        update(attr.id, a => ({
          ...a, componentes: a.componentes.filter(c => !same(c.id_atributo_componente, option.id_atributo_componente)),
        }));
      },
    ),
  };
}
