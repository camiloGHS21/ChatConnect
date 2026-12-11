import { describe, beforeEach, it, expect, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { PedidoRepository } from './pedido.repository.js';
import { PedidoEstadoModel, PedidoModel } from '../models/pedido.model.js';

function crearQueryBuilder() {
  const qb: any = {};
  for (const metodo of [
    'select',
    'addSelect',
    'leftJoinAndSelect',
    'where',
    'andWhere',
    'orderBy',
  ]) {
    qb[metodo] = vi.fn(() => qb);
  }
  qb.getMany = vi.fn();
  qb.getRawOne = vi.fn();
  qb.getOne = vi.fn();
  return qb;
}

function crearPedido(overrides: Record<string, any> = {}) {
  return {
    id: '10',
    numeroPedido: 'PED-10',
    terceroId: '179',
    createdAt: new Date(),
    updatedAt: new Date('2026-01-01T12:00:00Z'),
    tipoEntrega: null,
    direccionEntrega: null,
    latitud: '5.3181400',
    longitud: '-75.7868400',
    subtotal: '68000',
    descuento: '0',
    impuesto: '0',
    envio: '0',
    total: '68000',
    estado: 'pagado',
    nota: null,
    tercero: {
      razonSocial: null,
      nombre: 'Camilo',
      apellido: 'Grajales',
      whatsapp: '573182483607',
    },
    detalles: [
      {
        id: '1',
        productoId: '2',
        producto: { nombre: 'Taladro', codigoInterno: 'FER-0001' },
        cantidad: '2',
        precioUnitario: '34000',
        descuento: '0',
        impuesto: '0',
        total: '68000',
        nota: null,
      },
    ],
    estados: [{ id: '5', estado: 'pagado', comentario: 'ok', createdAt: '2026-10-16' }],
    ...overrides,
  } as unknown as PedidoModel;
}

describe('PedidoRepository', () => {
  let repo: PedidoRepository;
  let qb: any;
  const createQueryBuilder = vi.fn();
  const transaction = vi.fn();
  const findOne = vi.fn();
  const update = vi.fn();
  const insert = vi.fn();
  const query = vi.fn();
  const manager = { transaction, findOne, update, insert, query };
  const mockPedidoRepo = { createQueryBuilder, manager } as unknown as Repository<PedidoModel>;

  beforeEach(() => {
    vi.resetAllMocks();
    query.mockResolvedValue([]);
    qb = crearQueryBuilder();
    createQueryBuilder.mockReturnValue(qb);
    transaction.mockImplementation(async (cb: any) => cb(manager));
    repo = new PedidoRepository(mockPedidoRepo);
  });

  it('listar consulta por empresa, ordena descendente y mapea el pedido completo', async () => {
    qb.getMany.mockResolvedValueOnce([crearPedido()]);

    const res = await repo.listar(1);

    expect(createQueryBuilder).toHaveBeenCalledWith('p');
    expect(qb.where).toHaveBeenCalledWith('p.empresaId = :empresaId', { empresaId: 1 });
    expect(qb.orderBy).toHaveBeenCalledWith('p.id', 'DESC');
    expect(qb.andWhere).not.toHaveBeenCalled();

    expect(res).toHaveLength(1);
    const p = res[0];
    expect(p.id).toBe(10);
    expect(p.numero_pedido).toBe('PED-10');
    expect(p.cliente_id).toBe(179);
    expect(p.cliente_nombre).toBe('Camilo Grajales');
    expect(p.whatsapp).toBe('+57 318 248 3607');
    expect(p.whatsapp_raw).toBe('573182483607');
    expect(p.fecha.startsWith('Hoy')).toBe(true);
    expect(p.tipo_entrega).toBe('domicilio');
    expect(p.direccion_entrega).toBe('Retiro en Tienda');
    expect(p.latitud).toBeCloseTo(5.31814, 5);
    expect(p.longitud).toBeCloseTo(-75.78684, 5);
    expect(p.subtotal).toBe(68000);
    expect(p.total).toBe(68000);
    expect(p.estado).toBe('pagado');
    expect(p.items[0]).toMatchObject({
      id: 1,
      producto_id: 2,
      producto: 'Taladro',
      codigo: 'FER-0001',
      cantidad: 2,
      unitario: 34000,
      subtotal: 68000,
    });
    expect(p.historial_estados[0]).toMatchObject({ id: 5, estado: 'pagado', comentario: 'ok' });
  });

  it('listar aplica los filtros de estado y búsqueda con parámetros normalizados', async () => {
    qb.getMany.mockResolvedValueOnce([]);

    await repo.listar(3, { estado: 'entregado', search: '  Camilo  ' });

    expect(qb.andWhere).toHaveBeenNthCalledWith(1, 'LOWER(p.estado) = LOWER(:estado)', {
      estado: 'entregado',
    });
    const [sql, params] = qb.andWhere.mock.calls[1];
    expect(sql).toContain('LIKE');
    expect(params).toEqual({ term: '%camilo%' });
    expect(createQueryBuilder).toHaveBeenCalledTimes(1);
  });

  it('listar ignora el filtro de estado "all" y búsquedas vacías', async () => {
    qb.getMany.mockResolvedValueOnce([]);

    await repo.listar(1, { estado: 'all', search: '   ' });

    expect(qb.andWhere).not.toHaveBeenCalled();
  });

  it('mapear aplica valores por defecto y "Cliente Sin Registrar" sin datos', async () => {
    qb.getMany.mockResolvedValueOnce([
      crearPedido({
        tercero: undefined,
        createdAt: null,
        latitud: null,
        longitud: null,
        tipoEntrega: null,
        direccionEntrega: null,
        subtotal: null,
        total: null,
        estado: null,
        detalles: undefined,
        estados: undefined,
      }),
    ]);

    const [p] = await repo.listar(1);

    expect(p.cliente_nombre).toBe('Cliente Sin Registrar');
    expect(p.whatsapp).toBe('Sin WhatsApp');
    expect(p.whatsapp_raw).toBe('');
    expect(p.fecha).toBe('Reciente');
    expect(p.latitud).toBeNull();
    expect(p.longitud).toBeNull();
    expect(p.subtotal).toBe(0);
    expect(p.total).toBe(0);
    expect(p.estado).toBe('pendiente');
    expect(p.tipo_entrega).toBe('domicilio');
    expect(p.direccion_entrega).toBe('Retiro en Tienda');
    expect(p.items).toEqual([]);
    expect(p.historial_estados).toEqual([]);
  });

  it('mapear usa "Cliente WhatsApp" cuando hay tercero sin nombre ni razón social', async () => {
    qb.getMany.mockResolvedValueOnce([
      crearPedido({ tercero: { razonSocial: '  ', nombre: '', apellido: '', whatsapp: '3182483607' } }),
    ]);

    const [p] = await repo.listar(1);

    expect(p.cliente_nombre).toBe('Cliente WhatsApp');
    expect(p.whatsapp).toBe('+3182483607');
    expect(p.whatsapp_raw).toBe('3182483607');
  });

  it('formatearFechaHumana marca los pedidos de ayer', async () => {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    ayer.setHours(9, 0, 0, 0);

    qb.getMany.mockResolvedValueOnce([crearPedido({ createdAt: ayer })]);

    const [p] = await repo.listar(1);

    expect(p.fecha.startsWith('Ayer')).toBe(true);
  });

  it('obtenerKpis convierte los agregados crudos a números', async () => {
    qb.getRawOne.mockResolvedValueOnce({
      pendientes: '4',
      preparacion: '3',
      despachados: '1',
      entregados: '2',
    });

    const kpis = await repo.obtenerKpis(1);

    expect(kpis).toEqual({
      totalPendientes: 4,
      totalPreparacion: 3,
      totalDespachados: 1,
      totalEntregados: 2,
    });
    expect(qb.select).toHaveBeenCalledWith(
      "COUNT(CASE WHEN p.estado = 'pendiente' THEN 1 END)",
      'pendientes',
    );
    expect(qb.addSelect).toHaveBeenCalledWith(
      "COUNT(CASE WHEN p.estado = 'en_preparacion' THEN 1 END)",
      'preparacion',
    );
    expect(qb.addSelect).toHaveBeenCalledWith(
      "COUNT(CASE WHEN p.estado = 'despachado' THEN 1 END)",
      'despachados',
    );
    expect(qb.where).toHaveBeenCalledWith('p.empresaId = :empresaId', { empresaId: 1 });
  });

  it('obtenerKpis retorna ceros cuando no hay filas', async () => {
    qb.getRawOne.mockResolvedValueOnce(undefined);

    await expect(repo.obtenerKpis(1)).resolves.toEqual({
      totalPendientes: 0,
      totalPreparacion: 0,
      totalDespachados: 0,
      totalEntregados: 0,
    });
  });

  it('obtenerPorId lanza NotFoundException cuando el pedido no existe', async () => {
    qb.getOne.mockResolvedValueOnce(null);

    await expect(repo.obtenerPorId(999, 1)).rejects.toThrow(NotFoundException);
    expect(qb.where).toHaveBeenCalledWith('p.id = :id AND p.empresaId = :empresaId', {
      id: 999,
      empresaId: 1,
    });
  });


  it('actualizarEstado rechaza un estado no permitido sin abrir transacción', async () => {
    await expect(repo.actualizarEstado(1, 1, 'enviado')).rejects.toThrow(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('actualizarEstado lanza NotFoundException si el pedido no pertenece a la empresa', async () => {
    findOne.mockResolvedValueOnce(null);

    await expect(repo.actualizarEstado(1, 1, 'entregado')).rejects.toThrow(NotFoundException);
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('actualizarEstado no deja pasar un borrador a otro estado, salvo cancelarlo', async () => {
    findOne.mockResolvedValueOnce({ id: 5, empresaId: 1, estado: 'borrador' });

    await expect(repo.actualizarEstado(5, 1, 'despachado')).rejects.toThrow('Un borrador no cambia de estado');
    expect(update).not.toHaveBeenCalled();
  });

  it('actualizarEstado no registra historial si el estado es el mismo', async () => {
    findOne.mockResolvedValueOnce({ id: 1, empresaId: 1, estado: 'entregado' });
    qb.getOne.mockResolvedValueOnce(crearPedido({ estado: 'entregado' }));

    const pedido = await repo.actualizarEstado(1, 1, 'entregado');

    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(pedido.estado).toBe('entregado');
  });

  it('actualizarEstado normaliza el estado, actualiza y registra el historial', async () => {
    findOne.mockResolvedValueOnce({ id: 4, empresaId: 1, estado: 'pendiente' });
    qb.getOne.mockResolvedValueOnce(crearPedido({ estado: 'entregado' }));

    await repo.actualizarEstado(4, 1, '  ENTREGADO  ', 'Entregado al cliente');

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(PedidoModel, { id: 4, empresaId: 1 }, { estado: 'entregado' });
    expect(insert).toHaveBeenCalledWith(PedidoEstadoModel, {
      pedidoId: 4,
      estado: 'entregado',
      comentario: 'Entregado al cliente',
    });
  });

  it('actualizarEstado usa un comentario por defecto cuando no se envía', async () => {
    findOne.mockResolvedValueOnce({ id: 4, empresaId: 1, estado: 'pendiente' });
    qb.getOne.mockResolvedValueOnce(crearPedido({ estado: 'despachado' }));

    await repo.actualizarEstado(4, 1, 'despachado');

    expect(insert).toHaveBeenCalledWith(PedidoEstadoModel, {
      pedidoId: 4,
      estado: 'despachado',
      comentario: 'Cambio a despachado',
    });
  });
});
