// GET /catalogos entrega las opciones por separado y POST /atributos las incluye en el registro.
export const buildInitialAttributes = (attributes = [], components = []) =>
  attributes.map(attribute => {
    const id = attribute.id ?? attribute.id_atributo;
    const options = attribute.componentes ?? components.filter(c => String(c.atributo_id) === String(id));
    return {
      ...attribute,
      id_atributo: id,
      componentes: options.map(c => ({ ...c, id_atributo_componente: c.id ?? c.id_atributo_componente })),
    };
  });
