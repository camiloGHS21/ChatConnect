import { describe, beforeEach, it, expect, vi } from 'vitest';
import { DashboardRepository } from './dashboard.repository.js';
import type { DashboardOperacionRepository } from './dashboard-operacion.repository.js';
import type { DashboardChatRepository } from './dashboard-chat.repository.js';

function ymActual(): string {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
}

describe('DashboardRepository', () => {
  let repo: DashboardRepository;

  const operacion = {
    contarClientes: vi.fn(),
    kpisPedidos: vi.fn(),
    kpisInventario: vi.fn(),
    ultimosPedidos: vi.fn(),
    zonasEntrega: vi.fn(),
    topProductos: vi.fn(),
    seriePedidosMensual: vi.fn(),
  };
  const chat = {
    contarConversaciones: vi.fn(),
    contarMensajes: vi.fn(),
    distribucionModo: vi.fn(),
    serieMensajesMensual: vi.fn(),
    canalesAtencion: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new DashboardRepository(
      operacion as unknown as DashboardOperacionRepository,
      chat as unknown as DashboardChatRepository,
    );

    operacion.contarClientes.mockResolvedValue(10);
    operacion.kpisPedidos.mockResolvedValue({
      total_pedidos: 20,
      ventas_total: 1000,
      pedidos_hoy: 2,
      monto_hoy: 100,
    });
    operacion.kpisInventario.mockResolvedValue({
      productos_activos: 5,
      stock_criticos: 1,
      stock_disponible_total: 50,
    });
    operacion.ultimosPedidos.mockResolvedValue([{ id: 7 }]);
    operacion.zonasEntrega.mockResolvedValue([
      { name: 'Pereira', amount: 3 },
      { name: 'Dosquebradas', amount: 1 },
    ]);
    operacion.topProductos.mockResolvedValue([{ id: 9 }]);
    operacion.seriePedidosMensual.mockResolvedValue([{ ym: ymActual(), total: 4 }]);

    chat.contarConversaciones.mockResolvedValue(30);
    chat.contarMensajes.mockResolvedValue(300);
    chat.distribucionModo.mockResolvedValue({ ia: 3, humano: 1 });
    chat.serieMensajesMensual.mockResolvedValue([{ ym: ymActual(), total: 9 }]);
    chat.canalesAtencion.mockResolvedValue([{ name: 'WhatsApp Meta', amount: 0 }]);
  });

  it('consolida KPIs, automatización, series y porcentajes', async () => {
    const resumen = await repo.obtenerResumen(1);

    expect(resumen.kpis).toEqual({
      clientes_whatsapp: 10,
      conversaciones: 30,
      mensajes_total: 300,
      pedidos_total: 20,
      ventas_total: 1000,
      pedidos_hoy: 2,
      monto_hoy: 100,
      productos_activos: 5,
      stock_criticos: 1,
      stock_disponible_total: 50,
    });

    expect(resumen.automatizacion).toEqual({ ia: 3, humano: 1, ia_porcentaje: 75 });

    expect(resumen.series.etiquetas).toHaveLength(12);
    expect(resumen.series.pedidos).toHaveLength(12);
    expect(resumen.series.mensajes).toHaveLength(12);
    expect(resumen.series.pedidos[11]).toBe(4);
    expect(resumen.series.mensajes[11]).toBe(9);
    expect(resumen.series.pedidos.slice(0, 11)).toEqual(new Array(11).fill(0));

    expect(resumen.zonas_entrega).toEqual([
      { name: 'Pereira', amount: 3, porcentaje: 75 },
      { name: 'Dosquebradas', amount: 1, porcentaje: 25 },
    ]);
    expect(resumen.canales_atencion).toEqual([
      { name: 'WhatsApp Meta', amount: 0, porcentaje: 0 },
    ]);
    expect(resumen.ultimos_pedidos).toEqual([{ id: 7 }]);
    expect(resumen.top_productos).toEqual([{ id: 9 }]);
    expect(typeof resumen.generado_en).toBe('string');
    expect(Number.isNaN(Date.parse(resumen.generado_en))).toBe(false);
  });

  it('usa la empresa 1 por defecto y propaga los límites a los sub-repositorios', async () => {
    await repo.obtenerResumen();

    expect(operacion.contarClientes).toHaveBeenCalledWith(1);
    expect(operacion.ultimosPedidos).toHaveBeenCalledWith(1, 4);
    expect(operacion.zonasEntrega).toHaveBeenCalledWith(1, 6);
    expect(operacion.topProductos).toHaveBeenCalledWith(1, 5);
    expect(chat.canalesAtencion).toHaveBeenCalledWith(1, 5);
    expect(chat.contarConversaciones).toHaveBeenCalledWith(1);
  });

  it('reporta 0% de automatización cuando no hay conversaciones', async () => {
    chat.distribucionModo.mockResolvedValue({ ia: 0, humano: 0 });

    const resumen = await repo.obtenerResumen(5);

    expect(resumen.automatizacion).toEqual({ ia: 0, humano: 0, ia_porcentaje: 0 });
    expect(operacion.contarClientes).toHaveBeenCalledWith(5);
  });

  it('etiqueta el último mes con el nombre corto del mes actual', async () => {
    const resumen = await repo.obtenerResumen(1);
    const esperado = new Date()
      .toLocaleDateString('es-CO', { month: 'short' })
      .replace('.', '');
    const label = esperado.charAt(0).toUpperCase() + esperado.slice(1);

    expect(resumen.series.etiquetas[11]).toBe(label);
    expect(resumen.series.etiquetas.every((e) => e.length > 0)).toBe(true);
  });

  it('redondea el porcentaje de la automatización a un decimal', async () => {
    chat.distribucionModo.mockResolvedValue({ ia: 1, humano: 2 });

    const resumen = await repo.obtenerResumen(1);

    expect(resumen.automatizacion.ia_porcentaje).toBe(33.3);
  });
});
