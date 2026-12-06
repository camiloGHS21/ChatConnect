import { catalogs, company, products, clients, orders, conversations, messages, dashboard, sequences, session, saleCatalog, saleCategories } from './data.js';

export function createApi() {
  const state = structuredClone({ catalogs, company, products, clients, orders, conversations, messages, dashboard, sequences });
  return (method, path, body) => {
    if (method === 'GET') {
      const routes = {
        '/login/csrf-token': { csrfToken: 'csrf-ficticio-e2e' }, '/login': { status: 'ok' },
        '/dashboard': state.dashboard,
        '/productos': state.products,
        '/productos/catalogos': { ...state.catalogs, retenciones: state.catalogs.retenciones.filter(row => row.estado === 'activo' && row.seleccionable) },
        '/productos/configuraciones/catalogos': state.catalogs,
        '/productos/siguiente-codigo': { codigo: 'QA-0003' },
        '/productos/departamentos': state.catalogs.departamentos, '/productos/ciudades': state.catalogs.ciudades,
        '/productos/proveedores': [], '/productos/colecciones': [],
        '/productos/chat/conversaciones': state.conversations,
        '/productos/chat/conversaciones/1/mensajes': state.messages,
        '/productos/chat/catalogo-disponible': [],
        '/clientes': state.clients,
        '/clientes/kpis': { total_clientes: 2, pedidos_formalizados: 2, ventas_whatsapp: 83300, georreferenciados_porcentaje: 0 },
        '/clientes/1': { ...state.clients[0], pedidos: state.orders.filter(row => row.cliente_id === 1) },
        '/inventario': state.products,
        '/inventario/kpis': { totalProductos: 2, totalReservado: 3, totalDisponible: 15, totalCriticos: 1 },
        '/pedido': state.orders,
        '/pedido/catalogo': saleCatalog,
        '/pedido/categorias': saleCategories,
        '/pedido/kpis': { totalPendientes: 1, totalPreparacion: 0, totalDespachados: 0, totalEntregados: 1 },
        '/pedido/1': state.orders[0], '/pedido/2': state.orders[1],
        '/empresa/perfil': state.company, '/consecutivos': state.sequences,
        '/empresa-datos/resumen': { clientes: 2, productos: 2, pedidos: 2, mensajes: 2, conversaciones: 1, categorias: 1, marcas: 1, carritos: 0, procesamientos_ia: 0 },
      };
      if (Object.hasOwn(routes, path)) return { body: routes[path] };
    }
    if (method === 'POST' && path === '/login') return { body: session };
    if (method === 'POST' && path === '/pedido') return { status: 201, body: { id: 3, numero_pedido: 'QA-PED-003', total: 107100 } };
    if (method === 'PATCH' && path === '/empresa/perfil') {
      Object.assign(state.company, body);
      return { body: state.company };
    }
    const retention = path.match(/^\/productos\/configuraciones\/retenciones\/(\d+)$/);
    if (method === 'PATCH' && retention) {
      const row = state.catalogs.retenciones.find(item => item.id === Number(retention[1]));
      if (!row) return { status: 404, body: { message: 'Retención de prueba inexistente' } };
      row.estado = body.estado;
      return { body: { id: row.id, estado: row.estado } };
    }
    return null;
  };
}
