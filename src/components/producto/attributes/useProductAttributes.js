import { useRef, useState } from 'react';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '../productErrorMessage';
import { buildInitialAttributes } from './attributeHelpers';
import { regenerateVariants } from './variantGenerator';

const same = (a, b) => String(a) === String(b);
const renombrar = (variantes, antes, despues) => (variantes || []).map(v => ({
  ...v,
  combinacion: String(v.combinacion || '').split(' | ')
    .map(parte => (parte.startsWith(antes) ? despues + parte.slice(antes.length) : parte)).join(' | '),
}));

/** Los atributos son de la empresa; aquí se asocian al producto y se editan o eliminan en la base de datos. */
export default function useProductAttributes(catalogs, setCatalogs, formData, updateField) {
  const [selectedAttrId, setSelectedAttrId] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [warning, setWarning] = useState('');
  const [deletion, setDeletion] = useState(null);
  const [editing, setEditing] = useState(null);
  const pendingId = useRef(null);
  const previous = useRef(null);
  const assigned = formData.atributos_asignados || [];
  const detached = formData.atributos_desasociados || [];
  const allAttributes = catalogs.atributos || [];
  const setAllAttributes = atributos => setCatalogs(prev => ({ ...prev, atributos }));

  const applyAssigned = (next, pool = allAttributes) => {
    updateField('atributos_asignados', next);
    updateField('variantes', regenerateVariants(next, pool, formData));
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const { atributos, atributosComponentes } = await productoService.getCatalogos();
      const updated = buildInitialAttributes(atributos, atributosComponentes);
      if (pendingId.current && !updated.some(a => same(a.id_atributo, pendingId.current))) {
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
      atributos: [...(prev.atributos || []).filter(a => !same(a.id_atributo, id)), attribute],
    }));
    setSelectedAttrId(id);
    pendingId.current = id;
    void refresh();
  };

  const unassign = attribute => {
    const id = String(attribute.id_atributo);
    const index = assigned.findIndex(a => same(a.id_atributo, id));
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
    const meta = allAttributes.find(a => same(a.id_atributo, id));
    if (!meta || assigned.some(a => same(a.id_atributo, id))) return;
    const saved = detached.find(a => same(a.id_atributo, id));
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

  const rename = (id, nombre) => {
    const actual = allAttributes.find(a => same(a.id_atributo, id));
    const cambiar = lista => lista.map(a => (same(a.id_atributo, id) ? { ...a, nombre } : a));
    setAllAttributes(cambiar(allAttributes));
    updateField('atributos_asignados', cambiar(assigned));
    updateField('atributos_desasociados', cambiar(detached));
    if (actual) updateField('variantes', renombrar(formData.variantes, `${actual.nombre}: `, `${nombre}: `));
  };

  const askDelete = ({ title, itemName, message, remove, failure }) => setDeletion({
    show: true,
    title,
    itemName,
    message,
    onHide: () => setDeletion(null),
    onConfirm: async () => {
      setRefreshing(true);
      try {
        await remove();
        setWarning('');
      } catch (err) {
        setWarning(getProductErrorMessage(err, failure));
      } finally {
        setRefreshing(false);
      }
    },
  });

  const confirmDelete = attribute => {
    const id = attribute.id_atributo;
    askDelete({
      title: '¿Eliminar atributo?',
      itemName: attribute.nombre,
      message: 'Se eliminará para todos los productos, junto con sus opciones. No se puede deshacer.',
      failure: 'No se pudo eliminar el atributo.',
      remove: async () => {
        await productoService.eliminarAtributo(id);
        setCatalogs(prev => ({ ...prev, atributos: prev.atributos.filter(a => !same(a.id_atributo, id)) }));
        updateField('atributos_desasociados', detached.filter(a => !same(a.id_atributo, id)));
        if (assigned.some(a => same(a.id_atributo, id))) applyAssigned(assigned.filter(a => !same(a.id_atributo, id)));
        if (same(pendingId.current, id)) pendingId.current = null;
        setSelectedAttrId('');
      },
    });
  };

  const confirmDeleteComponent = (attrId, compId) => {
    const attribute = allAttributes.find(a => same(a.id_atributo, attrId));
    const component = attribute?.componentes.find(c => same(c.id_atributo_componente, compId));
    if (!component) return;
    askDelete({
      title: '¿Eliminar opción?',
      itemName: `${attribute.nombre}: ${component.nombre}`,
      message: 'Se eliminará para todos los productos. No se puede deshacer.',
      failure: 'No se pudo eliminar la opción.',
      remove: async () => {
        await productoService.eliminarComponente(compId);
        const pool = allAttributes.map(a => (same(a.id_atributo, attrId)
          ? { ...a, componentes: a.componentes.filter(c => !same(c.id_atributo_componente, compId)) } : a));
        setAllAttributes(pool);
        applyAssigned(assigned.map(a => (same(a.id_atributo, attrId)
          ? { ...a, componentes_seleccionados: (a.componentes_seleccionados || []).filter(x => !same(x, compId)) } : a)), pool);
      },
    });
  };

  const saveComponent = (attrId, data, isEditing) => {
    const attribute = allAttributes.find(a => same(a.id_atributo, attrId));
    const actual = attribute?.componentes.find(c => same(c.id_atributo_componente, data.id_atributo_componente));
    const pool = allAttributes.map(a => (same(a.id_atributo, attrId) ? {
      ...a,
      componentes: isEditing
        ? a.componentes.map(c => (same(c.id_atributo_componente, data.id_atributo_componente) ? { ...c, ...data } : c))
        : [...a.componentes, data],
    } : a));
    setAllAttributes(pool);
    if (isEditing) {
      if (actual) updateField('variantes', renombrar(formData.variantes, `${attribute.nombre}: ${actual.nombre}`, `${attribute.nombre}: ${data.nombre}`));
      return;
    }
    applyAssigned(assigned.map(a => (same(a.id_atributo, attrId)
      ? { ...a, componentes_seleccionados: [...(a.componentes_seleccionados || []), data.id_atributo_componente] } : a)), pool);
  };

  return {
    allAttributes, assigned, applyAssigned, handleCreated, unassign, confirmDeleteComponent, saveComponent,
    deletion, editing, closeEditing: () => setEditing(null), rename,
    selector: {
      selectedAttrId, setSelectedAttrId, detached, onAssignAttribute: assign,
      onEdit: setEditing, onDelete: confirmDelete,
      loading: catalogs.atributos === undefined || refreshing,
      error: warning || (catalogs.atributos === null ? 'No se pudieron cargar los atributos.' : ''),
      onRetry: refresh,
    },
  };
}
