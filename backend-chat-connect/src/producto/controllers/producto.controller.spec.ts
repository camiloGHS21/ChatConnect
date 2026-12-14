import { describe, beforeEach, it, expect, vi } from 'vitest';
import { ProductoController } from './producto.controller.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { RetencionRepository } from '../repositories/retencion.repository.js';
import type { ProductoRepository } from '../repositories/producto.repository.js';

describe('ProductoController', () => {
  const mocks = {
    getCatalogos: vi.fn(),
    getSiguienteCodigo: vi.fn(),
    seedFerreteria: vi.fn(),
    crearProducto: vi.fn(),
    sincronizarConMetaCatalog: vi.fn(),
    crearCategoria: vi.fn(),
    crearSubcategoria: vi.fn(),
    crearMarca: vi.fn(),
    crearImpuesto: vi.fn(),
    crearListaPrecio: vi.fn(),
    crearProveedor: vi.fn(),
    crearAtributo: vi.fn(),
    crearComponente: vi.fn(),
    getProductos: vi.fn(),
    getProductoPorId: vi.fn(),
    actualizarProducto: vi.fn(),
    eliminarTodosLosProductos: vi.fn(),
    eliminarProducto: vi.fn(),
    getCatalogosConfiguracion: vi.fn(),
    actualizarCategoria: vi.fn(),
    eliminarCategoria: vi.fn(),
    actualizarMarca: vi.fn(),
    eliminarMarca: vi.fn(),
    actualizarListaPrecio: vi.fn(),
    eliminarListaPrecio: vi.fn(),
    actualizarImpuesto: vi.fn(),
    getDepartamentos: vi.fn(),
    crearDepartamento: vi.fn(),
    getCiudades: vi.fn(),
    crearCiudad: vi.fn(),
    getColeccionesMeta: vi.fn(),
    getProductosDeColeccionMeta: vi.fn(),
    crearColeccionMeta: vi.fn(),
    eliminarColeccionMeta: vi.fn(),
    sincronizarColeccionesMeta: vi.fn(),
    enviarColeccionWhatsApp: vi.fn(),
    getConversacionesChat: vi.fn(),
    obtenerOCrearConversacion: vi.fn(),
    getMensajesConversacionChat: vi.fn(),
    cambiarModoConversacion: vi.fn(),
    enviarMensajeTextoChat: vi.fn(),
    getCatalogoDisponibleChat: vi.fn(),
    enviarProductoChat: vi.fn(),
    enviarCategoriasChat: vi.fn(),
    enviarCatalogoMultiCategoria: vi.fn(),
  };
  const repo = mocks as unknown as ProductoRepository;
  const retencionRepo = { actualizarEstado: vi.fn() };

  let controller: ProductoController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new ProductoController(repo, retencionRepo as unknown as RetencionRepository);
  });

  it('getCatalogos, getSiguienteCodigo y seedFerreteria usan empresa por defecto 1', async () => {
    await controller.getCatalogos(undefined);
    await controller.getSiguienteCodigo(undefined);
    await controller.seedFerreteria(undefined);

    expect(mocks.getCatalogos).toHaveBeenCalledWith(1);
    expect(mocks.getSiguienteCodigo).toHaveBeenCalledWith(1);
    expect(mocks.seedFerreteria).toHaveBeenCalledWith(1);
  });

  it('getCatalogos convierte empresa_id a número', async () => {
    await controller.getCatalogos('5', '73');

    expect(mocks.getCatalogos).toHaveBeenCalledWith(5, { producto_id: '73' });
  });

  it('crearProducto prioriza dto.empresa_id sobre el query param', async () => {
    const dto = { nombre: 'Taladro', empresa_id: 9 } as any;

    await controller.crearProducto(dto, '3');

    expect(mocks.crearProducto).toHaveBeenCalledWith(dto, 9);
  });

  it('crearProducto usa el query param y cae en 1 cuando no hay datos', async () => {
    await controller.crearProducto({ nombre: 'Taladro' } as any, '4');
    await controller.crearProducto({ nombre: 'Taladro' } as any, undefined);

    expect(mocks.crearProducto).toHaveBeenNthCalledWith(1, { nombre: 'Taladro' }, 4);
    expect(mocks.crearProducto).toHaveBeenNthCalledWith(2, { nombre: 'Taladro' }, 1);
  });

  it('syncMeta parsea el id del producto y la empresa', async () => {
    await controller.syncMeta('12', '4');
    await controller.syncMeta('12', undefined);

    expect(mocks.sincronizarConMetaCatalog).toHaveBeenNthCalledWith(1, 12, 4);
    expect(mocks.sincronizarConMetaCatalog).toHaveBeenNthCalledWith(2, 12, 1);
  });

  const catalogos: Array<[string, ReturnType<typeof vi.fn>]> = [
    ['crearCategoria', mocks.crearCategoria],
    ['crearSubcategoria', mocks.crearSubcategoria],
    ['crearMarca', mocks.crearMarca],
    ['crearImpuesto', mocks.crearImpuesto],
    ['crearListaPrecio', mocks.crearListaPrecio],
    ['crearProveedor', mocks.crearProveedor],
    ['crearAtributo', mocks.crearAtributo],
    ['crearComponente', mocks.crearComponente],
  ];

  it.each(catalogos)('%s delega el dto y la empresa por defecto 1', async (nombre, fn) => {
    const dto = { nombre: 'X' } as any;

    await (controller as any)[nombre](dto, undefined);

    expect(fn).toHaveBeenCalledWith(dto, 1);
  });

  it('crearCategoria prioriza dto.empresa_id y crea* convierte empresa_id del query', async () => {
    const dto = { nombre: 'X', empresa_id: 9 } as any;

    await controller.crearCategoria(dto, '2');
    await controller.crearMarca({ nombre: 'Y' } as any, '6');

    expect(mocks.crearCategoria).toHaveBeenCalledWith(dto, 9);
    expect(mocks.crearMarca).toHaveBeenCalledWith({ nombre: 'Y' }, 6);
  });

  it('getProductos y getProductoPorId delegan y parsean el id', async () => {
    await controller.getProductos(undefined);
    await controller.getProductoPorId('10', '3');

    expect(mocks.getProductos).toHaveBeenCalledWith(1);
    expect(mocks.getProductoPorId).toHaveBeenCalledWith(10, 3);
  });

  it('actualizarProducto (PUT) prioriza dto.empresa_id y parsea el id', async () => {
    const dto = { nombre: 'Nuevo', empresa_id: 8 } as any;

    await controller.actualizarProducto('9', dto, '2');

    expect(mocks.actualizarProducto).toHaveBeenCalledWith(9, dto, 8);
  });

  it('patchProducto usa el query param como empresa y parsea el id', async () => {
    const dto = { nombre: 'Nuevo' } as any;

    await controller.patchProducto('9', dto, '2');

    expect(mocks.actualizarProducto).toHaveBeenCalledWith(9, dto, 2);
  });

  it('eliminarTodos y postEliminarTodos delegan con la empresa por defecto 1', async () => {
    await controller.eliminarTodos(undefined);
    await controller.postEliminarTodos(undefined);

    expect(mocks.eliminarTodosLosProductos).toHaveBeenNthCalledWith(1, 1);
    expect(mocks.eliminarTodosLosProductos).toHaveBeenNthCalledWith(2, 1);
  });

  it('eliminarProducto parsea el id y usa la empresa por defecto 1', async () => {
    await controller.eliminarProducto('7', undefined);

    expect(mocks.eliminarProducto).toHaveBeenCalledWith(7, 1);
  });

  it('getConfiguraciones delega con la empresa por defecto 1', async () => {
    await controller.getConfiguraciones(undefined);

    expect(mocks.getCatalogosConfiguracion).toHaveBeenCalledWith(1);
  });

  it('las actualizaciones de configuración parsean el id y la empresa', async () => {
    const dto = { nombre: 'Nuevo' } as any;

    await controller.actualizarCategoria('1', dto, '3');
    await controller.actualizarMarca('2', dto, '3');
    await controller.actualizarListaPrecio('3', dto, '3');
    await controller.actualizarImpuesto('4', dto, '3');

    expect(mocks.actualizarCategoria).toHaveBeenCalledWith(1, dto, 3);
    expect(mocks.actualizarMarca).toHaveBeenCalledWith(2, dto, 3);
    expect(mocks.actualizarListaPrecio).toHaveBeenCalledWith(3, dto, 3);
    expect(mocks.actualizarImpuesto).toHaveBeenCalledWith(4, dto, 3);
  });

  it.each(['activo', 'inactivo'])('PATCH retención delega estado %s con ID y empresa scoped', async (estado) => {
    const result = { id: 12, estado };
    retencionRepo.actualizarEstado.mockResolvedValue(result);
    const dto = { estado, empresa_id: 99, porcentaje: 50 };

    await expect(controller.actualizarRetencion('12', dto, '3')).resolves.toBe(result);
    expect(retencionRepo.actualizarEstado).toHaveBeenCalledExactlyOnceWith(12, estado, 3);
  });

  it('PATCH retención usa empresa 1 cuando se omite el query param', async () => {
    await controller.actualizarRetencion('12', { estado: 'activo' }, undefined);
    expect(retencionRepo.actualizarEstado).toHaveBeenCalledExactlyOnceWith(12, 'activo', 1);
  });

  it.each([
    ['0', 'activo', '3', 0, 3],
    ['12abc', 'activo', '3', NaN, 3],
    ['12', 'activo', '0', 12, 0],
    ['12', 'inválido', '3', 12, 3],
  ] as const)('PATCH retención delega validación de ID %s, estado %s y empresa %s', async (id, estado, empresa, parsedId, parsedEmpresa) => {
    const error = new BadRequestException('Retención inválida');
    retencionRepo.actualizarEstado.mockRejectedValue(error);

    await expect(controller.actualizarRetencion(id, { estado }, empresa)).rejects.toBe(error);
    expect(retencionRepo.actualizarEstado).toHaveBeenCalledExactlyOnceWith(parsedId, estado, parsedEmpresa);
  });

  it('PATCH retención propaga el rechazo de un ID no encontrado en la empresa', async () => {
    const error = new NotFoundException('Retención no encontrada para la empresa');
    retencionRepo.actualizarEstado.mockRejectedValue(error);
    await expect(controller.actualizarRetencion('12', { estado: 'activo' }, '8')).rejects.toBe(error);
    expect(retencionRepo.actualizarEstado).toHaveBeenCalledExactlyOnceWith(12, 'activo', 8);
  });

  it('las eliminaciones de configuración parsean el id y usan la empresa por defecto 1', async () => {
    await controller.eliminarCategoria('1', undefined);
    await controller.eliminarMarca('2', undefined);
    await controller.eliminarListaPrecio('3', undefined);

    expect(mocks.eliminarCategoria).toHaveBeenCalledWith(1, 1);
    expect(mocks.eliminarMarca).toHaveBeenCalledWith(2, 1);
    expect(mocks.eliminarListaPrecio).toHaveBeenCalledWith(3, 1);
  });

  it('departamentos y ciudades delegan a los métodos de geografía', async () => {
    const dtoDep = { nombre: 'Risaralda' } as any;
    const dtoCiudad = { id_departamento: 1, nombre: 'Pereira' } as any;

    await controller.getDepartamentos();
    await controller.crearDepartamento(dtoDep);
    await controller.getCiudades('5');
    await controller.getCiudades(undefined);
    await controller.crearCiudad(dtoCiudad);

    expect(mocks.getDepartamentos).toHaveBeenCalledWith();
    expect(mocks.crearDepartamento).toHaveBeenCalledWith(dtoDep);
    expect(mocks.getCiudades).toHaveBeenNthCalledWith(1, 5);
    expect(mocks.getCiudades).toHaveBeenNthCalledWith(2, undefined);
    expect(mocks.crearCiudad).toHaveBeenCalledWith(dtoCiudad);
  });

  it('las operaciones de colecciones Meta delegan en sus métodos', async () => {
    const dtoColeccion = { name: 'Ofertas', tipo: 'categoria', empresa_id: 8 } as any;

    await controller.getColecciones(undefined);
    await controller.getProductosDeColeccion('set-1', '3');
    await controller.crearColeccion(dtoColeccion, '2');
    await controller.eliminarColeccion('set-1', undefined);
    await controller.sincronizarColecciones(undefined);
    await controller.enviarColeccionWhatsApp({ nombreColeccion: 'X', empresa_id: 5 } as any, '4');

    expect(mocks.getColeccionesMeta).toHaveBeenCalledWith(1);
    expect(mocks.getProductosDeColeccionMeta).toHaveBeenCalledWith('set-1', 3);
    expect(mocks.crearColeccionMeta).toHaveBeenCalledWith(dtoColeccion, 8);
    expect(mocks.eliminarColeccionMeta).toHaveBeenCalledWith('set-1', 1);
    expect(mocks.sincronizarColeccionesMeta).toHaveBeenCalledWith(1);
    expect(mocks.enviarColeccionWhatsApp).toHaveBeenCalledWith(
      { nombreColeccion: 'X', empresa_id: 5 },
      5,
    );
  });

  it('getConversaciones y getMensajesConversacion delegan y parsean el id', async () => {
    await controller.getConversaciones(undefined);
    await controller.getMensajesConversacion('4', '2');

    expect(mocks.getConversacionesChat).toHaveBeenCalledWith(1);
    expect(mocks.getMensajesConversacionChat).toHaveBeenCalledWith(4, 2);
  });

  it('obtenerOCrearConversacion convierte el clienteId a número', async () => {
    await controller.obtenerOCrearConversacion('7' as any, '3');

    expect(mocks.obtenerOCrearConversacion).toHaveBeenCalledWith(7, 3);
  });

  it('cambiarModoConversacion y enviarMensajeTextoChat parsean el id y la empresa', async () => {
    await controller.cambiarModoConversacion('4', 'humano', undefined);
    await controller.enviarMensajeTextoChat('4', 'Hola', '2');

    expect(mocks.cambiarModoConversacion).toHaveBeenCalledWith(4, 'humano', 1);
    expect(mocks.enviarMensajeTextoChat).toHaveBeenCalledWith(4, 'Hola', 2);
  });

  it('getCatalogoDisponibleChat delega con la empresa por defecto 1', async () => {
    await controller.getCatalogoDisponibleChat(undefined);

    expect(mocks.getCatalogoDisponibleChat).toHaveBeenCalledWith(1);
  });

  it('enviarProductoChat y enviarCategoriasChat priorizan dto.empresa_id', async () => {
    const dtoProducto = { codigo_interno: 'P-1', empresa_id: 8 } as any;
    const dtoCategorias = { categoria_ids: [1, 2] } as any;

    await controller.enviarProductoChat('4', dtoProducto, '2');
    await controller.enviarCategoriasChat('4', dtoCategorias, '3');

    expect(mocks.enviarProductoChat).toHaveBeenCalledWith(4, dtoProducto, 8);
    expect(mocks.enviarCategoriasChat).toHaveBeenCalledWith(4, dtoCategorias, 3);
  });

  it('enviarCatalogoMultiCategoria parsea el id y la empresa', async () => {
    await controller.enviarCatalogoMultiCategoria('4', undefined);

    expect(mocks.enviarCatalogoMultiCategoria).toHaveBeenCalledWith(4, 1);
  });
});
