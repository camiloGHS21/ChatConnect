import { useRef, useState } from 'react';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '../productErrorMessage';
import { buildInitialAttributes } from './attributeHelpers';

export default function useProductAttributes(catalogs, setCatalogs, formData, updateField) {
  const [selectedAttrId, setSelectedAttrId] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [warning, setWarning] = useState('');
  const [deletion, setDeletion] = useState(null);
  const pendingId = useRef(null);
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

  const confirmDelete = (attribute, unassign) => {
    const id = Number(attribute.id_atributo);
    const onSave = Boolean(unassign && catalogs.origen.producto_id);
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
          unassign?.(id);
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
    allAttributes, setAllAttributes, handleCreated, confirmDelete, deletion,
    selector: {
      selectedAttrId, setSelectedAttrId,
      loading: catalogs.atributos === undefined || refreshing,
      error: warning || (catalogs.atributos === null ? 'No se pudieron cargar los atributos.' : ''),
      onRetry: refresh,
    },
  };
}
