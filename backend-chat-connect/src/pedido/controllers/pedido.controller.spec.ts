import { describe, beforeEach, it, expect, vi } from 'vitest';
import { PedidoController } from './pedido.controller.js';
import type { PedidoRepository } from '../repositories/pedido.repository.js';
import type { PedidoCatalogoRepository } from '../repositories/pedido-catalogo.repository.js';
import type { PedidoVentaRepository } from '../repositories/pedido-venta.repository.js';

describe('PedidoController', () => {
  const listar = vi.fn();
  const obtenerKpis = vi.fn();
  const obtenerPorId = vi.fn();
  const actualizarEstado = vi.fn();
  const repo = {
    listar,
    obtenerKpis,
    obtenerPorId,
    actualizarEstado,
  } as unknown as PedidoRepository;

  const productos = vi.fn();
  const categorias = vi.fn();
  const crear = vi.fn();
  const ventaRepo = { crear } as unknown as PedidoVentaRepository;
  const catalogoRepo = { productos, categorias } as unknown as PedidoCatalogoRepository;

  let controller: PedidoController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new PedidoController(repo, ventaRepo, catalogoRepo, {} as any);
  });

  it('listar delega con la empresa por defecto 1 y los filtros de estado y búsqueda', async () => {
    listar.mockResolvedValue([]);

    await controller.listar(undefined, 'pagado', 'PED-10');

    expect(listar).toHaveBeenCalledWith(1, { estado: 'pagado', search: 'PED-10' });
  });

  it('listar convierte empresa_id a número y admite filtros vacíos', async () => {
    listar.mockResolvedValue([]);

    await controller.listar('5', undefined, undefined);

    expect(listar).toHaveBeenCalledWith(5, { estado: undefined, search: undefined });
  });

  it('obtenerKpis delega con la empresa por defecto 1', async () => {
    obtenerKpis.mockResolvedValue({ pendientes: 0 });

    await expect(controller.obtenerKpis(undefined)).resolves.toEqual({ pendientes: 0 });
    expect(obtenerKpis).toHaveBeenCalledWith(1);
  });

  it('obtenerKpis convierte empresa_id a número', async () => {
    obtenerKpis.mockResolvedValue({});

    await controller.obtenerKpis('12');

    expect(obtenerKpis).toHaveBeenCalledWith(12);
  });

  it('obtenerPorId delega el id y la empresa por defecto 1', async () => {
    obtenerPorId.mockResolvedValue({ id: 10 });

    await controller.obtenerPorId(10, undefined);

    expect(obtenerPorId).toHaveBeenCalledWith(10, 1);
  });

  it('obtenerPorId convierte empresa_id a número', async () => {
    obtenerPorId.mockResolvedValue({});

    await controller.obtenerPorId(4, '2');

    expect(obtenerPorId).toHaveBeenCalledWith(4, 2);
  });

  it('actualizarEstado delega el estado, el comentario y la empresa por defecto 1', async () => {
    actualizarEstado.mockResolvedValue({ id: 10, estado: 'enviado' });

    await controller.actualizarEstado(10, { estado: 'enviado', comentario: 'va en ruta' }, undefined);

    expect(actualizarEstado).toHaveBeenCalledWith(10, 1, 'enviado', 'va en ruta');
  });

  it('actualizarEstado soporta un body sin comentario y convierte empresa_id', async () => {
    actualizarEstado.mockResolvedValue({});

    await controller.actualizarEstado(10, { estado: 'cancelado' }, '3');

    expect(actualizarEstado).toHaveBeenCalledWith(10, 3, 'cancelado', undefined);
  });

  it('catalogo y categorias delegan con la empresa indicada', async () => {
    await controller.catalogo('7');
    await controller.categorias(undefined);

    expect(productos).toHaveBeenCalledWith(7);
    expect(categorias).toHaveBeenCalledWith(1);
  });

  it('crear guarda el pedido y devuelve su detalle completo', async () => {
    crear.mockResolvedValue(31);
    obtenerPorId.mockResolvedValue({ id: 31 });
    const dto = { items: [{ producto_id: 1, cantidad: 2 }] };

    await expect(controller.crear(dto, '7')).resolves.toEqual({ id: 31 });

    expect(crear).toHaveBeenCalledWith(dto, 7);
    expect(obtenerPorId).toHaveBeenCalledWith(31, 7);
  });
});
