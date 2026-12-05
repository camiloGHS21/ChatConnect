// Datos ficticios exclusivos de pruebas: nunca se importan desde src ni se envían a PostgreSQL.
export const company = {
  id: 1, nombre_comercial: 'ChatConnect QA', razon_social: 'Empresa de Pruebas', nit: '900000001',
  sector: 'Comercio de prueba', email: 'empresa@example.test', telefono: '6061234567',
  whatsapp: '570000000001', pais: 'Colombia', departamento: 'Risaralda', ciudad: 'Pereira',
  direccion: 'Dirección ficticia de pruebas', categoria_producto_obligatoria: true,
};
export const session = {
  token: 'token-ficticio-solo-e2e', user: { id: 1, nombre: 'Usuario QA', email: 'qa@example.test', empresa_id: 1, rol: 'admin' },
  empresa: { ...company, nombre: company.nombre_comercial },
};
export const retentions = [
  { id: 1, nombre: 'Retefuente compras de prueba', codigo: 'QA_COMPRAS', grupo: 'RENTA', tipo: 'PORCENTAJE',
    porcentaje: 2.5, base_calculo: 'PAGO', base_minima_uvt: 10, condicion: 'Registro ficticio para probar la interfaz; no es asesoría fiscal.',
    norma: 'Norma de referencia de prueba', fuente_url: 'https://normograma.dian.gov.co/', seleccionable: true,
    verificado_en: '2026-11-10', estado: 'activo', total_productos: 1 },
  { id: 2, nombre: 'ReteIVA de prueba', codigo: 'QA_IVA', grupo: 'IVA', tipo: 'PORCENTAJE',
    porcentaje: 15, base_calculo: 'IVA', base_minima_uvt: 10, condicion: 'Porcentaje del IVA, no del precio. Fixture de prueba.',
    norma: 'Referencia de prueba', fuente_url: 'https://normograma.dian.gov.co/', seleccionable: true,
    verificado_en: '2026-11-10', estado: 'activo', total_productos: 0 },
  { id: 3, nombre: 'Referencia municipal de prueba', codigo: 'QA_ICA', grupo: 'ICA', tipo: 'REFERENCIA',
    porcentaje: null, base_calculo: 'ESPECIAL', base_minima_uvt: null, condicion: 'Consultar norma territorial. Fixture sin tasa plana.',
    norma: 'Referencia de prueba', fuente_url: 'https://normograma.dian.gov.co/', seleccionable: false,
    verificado_en: '2026-11-10', estado: 'activo', total_productos: 0 },
];
export const catalogs = {
  categorias: [{ id: 1, nombre: 'Herramientas QA', estado: 'activo', total_productos: 2 }],
  subcategorias: [{ id: 1, categoria_id: 1, nombre: 'Manuales QA', estado: 'activo' }],
  marcas: [{ id: 1, nombre: 'Marca QA', estado: 'activo', total_productos: 2 }],
  listasPrecios: [{ id: 1, nombre: 'General QA', estado: 'activo', total_productos: 2 }],
  impuestos: [{ id: 1, codigo: 'QA_IVA19', nombre: 'IVA de prueba 19%', tipo: 'PORCENTAJE', porcentaje: 19, valor: null, estado: 'activo' }],
  retenciones: retentions,
  departamentos: [{ id: 1, codigo: '66', nombre: 'Risaralda' }],
  ciudades: [{ id: 1, id_departamento: 1, codigo: '66001', nombre: 'Pereira' }],
  tiposInventario: [{ id: 1, nombre: 'Bodega QA' }], medidas: [{ id: 1, codigo: '94', nombre: 'Unidad' }],
  atributos: [], atributosComponentes: [], proveedores: [],
};
export const products = [
  { id: 1, nombre: 'Martillo QA', sku: 'QA-001', categoria: 'Herramientas QA', marca: 'Marca QA',
    precio: 45000, disponible: 12, existencia: 14, reservado: 2, referencia: 'M-01', meta_sync_status: 'sincronizado' },
  { id: 2, nombre: 'Alicate QA', sku: 'QA-002', categoria: 'Herramientas QA', marca: 'Marca QA',
    precio: 25000, disponible: 3, existencia: 4, reservado: 1, referencia: 'A-02', meta_sync_status: 'pendiente' },
];
export const clients = [
  { id: 1, nombre: 'Cliente Alfa QA', email: 'alfa@example.test', whatsapp: '+57 000 000 0001', whatsapp_raw: '570000000001',
    documento: 'QA-1001', ciudad: 'Pereira', departamento: 'Risaralda', direccion: 'Dirección ficticia Alfa',
    latitud: null, longitud: null, pedidos_count: 1, total_compras: 53550, avatar: '/images/qa-avatar.svg' },
  { id: 2, nombre: 'Cliente Beta QA', email: 'beta@example.test', whatsapp: '+57 000 000 0002', whatsapp_raw: '570000000002',
    documento: 'QA-1002', ciudad: 'Pereira', departamento: 'Risaralda', direccion: 'Dirección ficticia Beta',
    latitud: null, longitud: null, pedidos_count: 0, total_compras: 0, avatar: '/images/qa-avatar.svg' },
];
const iva = [{ id: 1, nombre: 'IVA', porcentaje: 19, valor_fijo: 0 }];
export const saleCategories = [
  { id: 1, nombre: 'Herramientas QA', icono: null, imagen: null, subcategorias: [{ id: 11, nombre: 'Golpe QA' }, { id: 12, nombre: 'Medición QA' }] },
  { id: 2, nombre: 'Eléctricos QA', icono: null, imagen: null, subcategorias: [{ id: 21, nombre: 'Taladros QA' }] },
  { id: 3, nombre: 'Pinturas QA', icono: null, imagen: null, subcategorias: [] },
];
const base = { maneja_inventario: true, imagen: null, impuestos: iva, atributos: [], variantes: [], stock_por_variante: false };
export const saleCatalog = [
  { ...base, id: 1, nombre: 'Martillo QA', referencia: 'REF-001', sku: 'QA-0001', codigo_barras: '7700000000011',
    categoria: 'Herramientas QA', categoria_id: 1, subcategoria_id: 11, precio: 45000, disponible: 12 },
  { ...base, id: 2, nombre: 'Taladro QA', referencia: 'REF-002', sku: 'QA-0002', codigo_barras: '7700000000028',
    categoria: 'Eléctricos QA', categoria_id: 2, subcategoria_id: 21, precio: 189000, disponible: 0 },
  { ...base, id: 3, nombre: 'Guantes QA', referencia: 'REF-003', sku: 'QA-0003', codigo_barras: '7700000000035',
    categoria: 'Herramientas QA', categoria_id: 1, subcategoria_id: 12, precio: 10000, disponible: 7, stock_por_variante: true,
    atributos: [
      { id: 1, nombre: 'Talla', obligatorio: true, multiple: false, componentes: [{ id: 31, nombre: 'M', valor: null }, { id: 32, nombre: 'L', valor: null }] },
      { id: 2, nombre: 'Color', obligatorio: false, multiple: false, componentes: [{ id: 41, nombre: 'Rojo', valor: '#dc2626' }, { id: 42, nombre: 'Azul', valor: '#2563eb' }] },
    ],
    variantes: [
      { id: 301, sku: 'GUA-M', codigo_barras: '7700000000301', referencia: 'GUA-M', precio: 10000, componentes: [31], disponible: 7 },
      { id: 302, sku: 'GUA-L', codigo_barras: '7700000000302', referencia: 'GUA-L', precio: 12000, componentes: [32], disponible: 0 },
    ] },
];
export const orders = [
  { id: 1, numero_pedido: 'QA-PED-001', cliente_id: 1, cliente_nombre: clients[0].nombre, whatsapp: clients[0].whatsapp,
    fecha: '10/11/2026 09:00', estado: 'pendiente', tipo_entrega: 'domicilio', direccion_entrega: 'Dirección ficticia Alfa',
    total: 53550, subtotal: 45000, impuestos: 8550,
    items: [{ id: 1, nombre: 'Martillo QA', producto_nombre: 'Martillo QA', cantidad: 1, precio_unitario: 45000, subtotal: 45000 }] },
  { id: 2, numero_pedido: 'QA-PED-002', cliente_id: 2, cliente_nombre: clients[1].nombre, whatsapp: clients[1].whatsapp,
    fecha: '10/11/2026 08:00', estado: 'entregado', tipo_entrega: 'recoger', direccion_entrega: 'Tienda de prueba', total: 29750, items: [] },
];
export const conversations = [
  { id: 1, cliente_id: 1, nombre: clients[0].nombre, whatsapp: clients[0].whatsapp_raw, modo: 'humano',
    hora: '09:00', ultimo_mensaje: 'Consulta de prueba', no_leidos: 1, avatar: '/images/qa-avatar.svg' },
];
export const messages = [
  { id: 1, emisor: 'cliente', tipo: 'text', hora: '08:59', texto: 'Buenos días, ¿hay herramientas disponibles?' },
  { id: 2, emisor: 'humano', tipo: 'text', hora: '09:00', texto: '¡Hola! Te ayudamos a consultar el catálogo de prueba.' },
];
export const dashboard = {
  kpis: { clientes_whatsapp: 2, conversaciones: 1, pedidos_hoy: 2, monto_hoy: 83300, stock_criticos: 1 },
  automatizacion: { ia: 0, humano: 1, ia_porcentaje: 0 },
  series: { etiquetas: ['Lun', 'Mar', 'Mié'], mensajes: [3, 5, 2], pedidos: [1, 0, 2] },
  ultimos_pedidos: orders, zonas_entrega: [{ name: 'Pereira', porcentaje: 100, amount: 2 }],
  canales_atencion: [{ name: 'WhatsApp', porcentaje: 100, amount: 2 }],
  top_productos: [{ id: 1, nombre: 'Martillo QA', precio: 45000, cantidad: 1, ventas: 45000 }],
};
export const sequences = [
  { id: 1, modulo: 'producto', nombre: 'Productos', prefijo: 'QA-', consecutivo_actual: 2, longitud: 4, siguiente: 'QA-0003', estado: 'activo' },
];
