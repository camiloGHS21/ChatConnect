import { useState } from 'react';
import DeleteConfirmationModal from '@/components/DeleteConfirmationModal';
import AttributesSelectorCard from '@/components/producto/attributes/AttributesSelectorCard';
import AttributesAssignedList from '@/components/producto/attributes/AttributesAssignedList';
import VariantsTableCard from '@/components/producto/attributes/VariantsTableCard';
import ModalNuevoAtributo from '@/components/producto/attributes/ModalNuevoAtributo';
import ModalEditarAtributo from '@/components/producto/attributes/ModalEditarAtributo';
import ModalComponente from '@/components/producto/attributes/ModalComponente';
import useProductAttributes from '@/components/producto/attributes/useProductAttributes';

const AttributesComponentsForm = ({ formData, updateField, catalogs = {}, setCatalogs }) => {
  const {
    allAttributes, assigned, applyAssigned, handleCreated, selector, unassign,
    confirmDeleteComponent, saveComponent, deletion, editing, closeEditing, rename,
  } = useProductAttributes(catalogs, setCatalogs, formData, updateField);
  const [showAttrModal, setShowAttrModal] = useState(false);
  const [compModal, setCompModal] = useState({ show: false, attr: null, initialData: null });

  const handleToggleComponent = (attrId, compId) => {
    applyAssigned(assigned.map(a => {
      if (String(a.id_atributo) !== String(attrId)) return a;
      const cur = (a.componentes_seleccionados || []).map(String);
      const sId = String(compId);
      const next = cur.includes(sId) ? cur.filter(x => x !== sId) : [...cur, sId];
      return { ...a, componentes_seleccionados: next };
    }));
  };

  const handleToggleObligatorio = (attrId, isObl) => {
    updateField('atributos_asignados', assigned.map(a =>
      String(a.id_atributo) === String(attrId) ? { ...a, obligatorio: isObl } : a
    ));
  };

  return (
    <>
      <AttributesSelectorCard
        allAttributes={allAttributes}
        assignedAttributes={assigned}
        onOpenNewAttrModal={() => setShowAttrModal(true)}
        {...selector}
      />

      <AttributesAssignedList
        assignedAttributes={assigned}
        allAttributes={allAttributes}
        onToggleComponent={handleToggleComponent}
        onToggleObligatorio={handleToggleObligatorio}
        onOpenAddComponent={(attr) => setCompModal({ show: true, attr, initialData: null })}
        onOpenEditComponent={(attrId, attrNombre, comp) => setCompModal({ show: true, attr: { id_atributo: attrId, nombre: attrNombre }, initialData: comp })}
        onDeleteComponent={confirmDeleteComponent}
        onUnassignAttribute={unassign}
      />

      <VariantsTableCard
        variantes={formData.variantes || []}
      />

      {deletion && <DeleteConfirmationModal {...deletion} />}

      {editing && <ModalEditarAtributo attribute={editing} onHide={closeEditing} onSave={rename} />}

      <ModalNuevoAtributo
        show={showAttrModal}
        onHide={() => setShowAttrModal(false)}
        onSave={handleCreated}
        existingAttributes={allAttributes}
      />

      <ModalComponente
        show={compModal.show}
        attribute={compModal.attr}
        initialData={compModal.initialData}
        onHide={() => setCompModal({ show: false, attr: null, initialData: null })}
        onSave={saveComponent}
      />
    </>
  );
};

export default AttributesComponentsForm;
