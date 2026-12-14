import { useRef, useState } from 'react';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '../productErrorMessage';
import { buildInitialAttributes } from './attributeHelpers';
import { regenerateVariants } from './variantGenerator';

export default function useProductAttributes(catalogs, setCatalogs, formData, updateField) {
  const [selectedAttrId, setSelectedAttrId] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [warning, setWarning] = useState('');
  const [deletion, setDeletion] = useState(null);
  const pendingId = useRef(null);
  const previous = useRef(null);
  const assigned = formData.atributos_asignados || [];
  const detached = formData.atributos_desasociados || [];
  const removed = formData.atributos_eliminados || [];
  const allAttributes = (catalogs.atributos || []).filter(a => !removed.includes(Number(a.id_atributo)));
  const setAllAttributes = atributos => setCatalogs(prev => ({ ...prev, atributos }));

  const refresh = async () => {
    setRefreshing(true);
    try {
      const { atributos, atributosComponentes } = await productoService.getCatalogos(undefined, catalogs.origen);
      const updated = buildInitialAttributes(atributos, atributosComponentes);
      if (pendingId.current && !updated.some(a => String(a.id_atributo) === pendingId.current)) {
        setWarning('El atributo se guardó, pero aún no aparece en la consulta del catálogo.');
        return;
      }
      pendingId.current = null;
      setAllAttributes(updated);
      setWarning('');
    } catch {
      setWarning('No se pudo actualizar la lista de atributos.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreated = created => {
    const [attribute] = buildInitialAttributes([created]);
    const id = String(attribute.id_atributo);
    setCatalogs(prev => ({
      ...prev,
      atributos: [...(prev.atributos || []).filter(a => String(a.id_atributo) !== id), attribute],
    }));
    setSelectedAttrId(id);
    pendingId.current = id;
    void refresh();
  };

  const unassign = attribute => {
    const id = String(attribute.id_atributo);
    const index = assigned.findIndex(a => String(a.id_atributo) === id);
    if (index < 0) return;
    const remaining = assigned.filter((_, i) => i !== index);
    const variants = regenerateVariants(remaining, allAttributes, formData);
    previous.current = { id, before: formData.variantes, after: variants };
    updateField('atributos_desasociados', [...detached, { ...attribute, index }]);
    updateField('atributos_asignados', remaining);
    updateField('variantes', variants);
    setSelectedAttrId(id);
    setWarning('');
  };

  const assign = id => {
    const meta = allAttributes.find(a => String(a.id_atributo) === id);
    if (!meta || assigned.some(a => String(a.id_atributo) === id)) return;
    const saved = detached.find(a => String(a.id_atributo) === id);
    const options = new Set(meta.componentes.map(c => String(c.id_atributo_componente)));
    const selected = saved
      ? (saved.componentes_seleccionados || []).filter(c => options.has(String(c)))
      : meta.componentes.slice(0, 1).map(c => c.id_atributo_componente);
    const updated = [...assigned];
    updated.splice(saved?.index ?? updated.length, 0, {
      id_atributo: meta.id_atributo,
      nombre: meta.nombre,
      orden: saved?.orden ?? updated.length + 1,
      obligatorio: saved?.obligatorio ?? meta.obligatorio ?? false,
      componentes_seleccionados: selected,
    });
    const undo = previous.current;
    const restore = undo?.id === id && undo.after === formData.variantes && undo.before;
    updateField('atributos_desasociados', detached.filter(a => a !== saved));
    updateField('atributos_asignados', updated);
    updateField('variantes', restore || regenerateVariants(updated, allAttributes, formData));
    previous.current = null;
  };

  const confirmDelete = attribute => {
    const id = Number(attribute.id_atributo);
    const onSave = catalogs.origen.producto_id && detached.some(a => Number(a.id_atributo) === id);
    setDeletion({
      show: true,
      title: '¿Eliminar atributo?',
      itemName: attribute.nombre,
      message: onSave
        ? 'Se quitarán este atributo y sus variantes al guardar los cambios del producto. No se eliminarán existencias.'
        : 'Se quitarán el atributo y sus opciones de este producto. Esta acción no se puede deshacer.',
      onHide: () => setDeletion(null),
      onConfirm: async () => {
        try {
          if (onSave) {
            updateField('atributos_eliminados', [...removed, id]);
          } else {
            setRefreshing(true);
            await productoService.eliminarAtributo(id, catalogs.origen);
            setCatalogs(prev => ({
              ...prev, atributos: prev.atributos.filter(a => Number(a.id_atributo) !== id),
            }));
          }
          updateField('atributos_desasociados', detached.filter(a => Number(a.id_atributo) !== id));
          if (pendingId.current === String(id)) pendingId.current = null;
          setSelectedAttrId('');
          setWarning('');
        } catch (err) {
          setWarning(getProductErrorMessage(err, 'No se pudo eliminar el atributo.'));
        } finally {
          setRefreshing(false);
        }
      },
    });
  };

  return {
    allAttributes, setAllAttributes, handleCreated, unassign, confirmDelete, deletion,
    selector: {
      selectedAttrId, setSelectedAttrId, detached, onAssignAttribute: assign,
      loading: catalogs.atributos === undefined || refreshing,
      error: warning || (catalogs.atributos === null ? 'No se pudieron cargar los atributos.' : ''),
      onRetry: refresh,
    },
  };
}
