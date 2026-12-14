import { describe, beforeEach, it, expect, vi } from 'vitest';
import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { CatalogoRepository } from './catalogo.repository.js';
import type { RetencionRepository } from './retencion.repository.js';

const makeRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
  delete: vi.fn(),
});

describe('CatalogoRepository', () => {
  let repo: CatalogoRepository;
  let categoriaRepo: ReturnType<typeof makeRepo>;
  let subcategoriaRepo: ReturnType<typeof makeRepo>;
  let marcaRepo: ReturnType<typeof makeRepo>;
  let impuestoRepo: ReturnType<typeof makeRepo>;
  let listaPrecioRepo: ReturnType<typeof makeRepo>;
  let atributoRepo: ReturnType<typeof makeRepo>;
  let componenteRepo: ReturnType<typeof makeRepo>;
  let catalogoConfigRepo: { asegurarConfiguracionDianPorDefecto: any; getCatalogosConfiguracion: any };

  const retencionRepo = { asegurarPorDefecto: vi.fn(), listar: vi.fn() };
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    categoriaRepo = makeRepo();
    subcategoriaRepo = makeRepo();
    marcaRepo = makeRepo();
    impuestoRepo = makeRepo();
    listaPrecioRepo = makeRepo();
    atributoRepo = makeRepo();
    componenteRepo = makeRepo();
    retencionRepo.asegurarPorDefecto.mockResolvedValue(undefined);
    retencionRepo.listar.mockResolvedValue([]);
    catalogoConfigRepo = {
      asegurarConfiguracionDianPorDefecto: vi.fn(),
      getCatalogosConfiguracion: vi.fn(),
    };
    repo = new CatalogoRepository(
      categoriaRepo as any,
      subcategoriaRepo as any,
      marcaRepo as any,
      impuestoRepo as any,
      listaPrecioRepo as any,
      atributoRepo as any,
      componenteRepo as any,
      mockDataSource,
      catalogoConfigRepo as any,
      retencionRepo as unknown as RetencionRepository,
    );
  });

  it('asegurarConfiguracionDianPorDefecto delega en CatalogoConfigRepository con la empresa', async () => {
    await repo.asegurarConfiguracionDianPorDefecto(7);
    expect(catalogoConfigRepo.asegurarConfiguracionDianPorDefecto).toHaveBeenCalledWith(7);
  });

  it('getCatalogosConfiguracion delega en CatalogoConfigRepository', async () => {
    catalogoConfigRepo.getCatalogosConfiguracion.mockResolvedValue({ categorias: [] });
    const res = await repo.getCatalogosConfiguracion(3);
    expect(catalogoConfigRepo.getCatalogosConfiguracion).toHaveBeenCalledWith(3);
    expect(res).toEqual({ categorias: [] });
  });

  it('getCatalogos mapea todos los catálogos reales y pasa el empresaId a las consultas', async () => {
    catalogoConfigRepo.asegurarConfiguracionDianPorDefecto.mockResolvedValue(undefined);
    categoriaRepo.find.mockResolvedValue([{ id: 1, nombre: 'Ropa' }]);
    subcategoriaRepo.find.mockResolvedValue([{ id: 10, categoriaId: 1, nombre: 'Camisas' }]);
    marcaRepo.find.mockResolvedValue([{ id: 2, nombre: 'Adidas' }]);
    impuestoRepo.find.mockResolvedValue([
      { id: 3, codigo: 'IVA19', nombre: 'IVA', porcentaje: 19, valor: null, tipo: 'PORCENTAJE' },
    ]);
    listaPrecioRepo.find.mockResolvedValue([{ id: 4, nombre: 'General' }]);
    atributoRepo.find.mockResolvedValue([
      {
        id: 5,
        nombre: 'Talla',
        codigo: 'TALLA',
        descripcion: null,
        permiteMultiples: true,
        generaVariante: true,
        obligatorio: false,
      },
    ]);
    componenteRepo.find.mockResolvedValue([
      { id: 6, atributoId: 5, nombre: 'S', codigo: 'S', valor: 'S', descripcion: null, orden: 1 },
    ]);
    const retenciones = [{
      id: 7, nombre: 'Retefuente', codigo: 'RENTA-PRUEBA', tipo: 'PORCENTAJE', porcentaje: 2.5,
      base_calculo: 'PAGO', base_minima_uvt: 10, seleccionable: true, estado: 'activo',
      condicion: 'Condición de prueba', norma: 'Norma de prueba', fuente_url: 'https://www.dian.gov.co/',
    }];
    retencionRepo.listar.mockResolvedValue(retenciones);
    mockQuery
      .mockResolvedValueOnce([{ id: 8, nombre: 'Bodega', descripcion: 'Principal' }])
      .mockResolvedValueOnce([{ id: 9, codigo: '94', nombre: 'Unidad' }])
      .mockResolvedValueOnce([{ id: 11, nombre: 'Proveedor S.A.', numero_documento: '900' }]);

    const res = await repo.getCatalogos(2, { producto_id: 11 });

    expect(catalogoConfigRepo.asegurarConfiguracionDianPorDefecto).toHaveBeenCalledWith(2);
    expect(retencionRepo.asegurarPorDefecto).toHaveBeenCalledExactlyOnceWith(2);
    expect(retencionRepo.listar).toHaveBeenCalledExactlyOnceWith(2, true);
    expect(retencionRepo.asegurarPorDefecto.mock.invocationCallOrder[0]).toBeLessThan(
      catalogoConfigRepo.asegurarConfiguracionDianPorDefecto.mock.invocationCallOrder[0],
    );
    expect(catalogoConfigRepo.asegurarConfiguracionDianPorDefecto.mock.invocationCallOrder[0]).toBeLessThan(
      retencionRepo.listar.mock.invocationCallOrder[0],
    );
    expect(res.categorias).toEqual([{ id: 1, nombre: 'Ropa' }]);
    expect(res.subcategorias).toEqual([{ id: 10, categoria_id: 1, nombre: 'Camisas' }]);
    expect(res.marcas).toEqual([{ id: 2, nombre: 'Adidas' }]);
    expect(res.impuestos[0]).toEqual({
      id: 3,
      codigo: 'IVA19',
      nombre: 'IVA',
      porcentaje: 19,
      valor: null,
      tipo: 'PORCENTAJE',
    });
    expect(res.listasPrecios).toEqual([{ id: 4, nombre: 'General' }]);
    expect(res.retenciones).toEqual(retenciones);
    expect(res.tiposInventario).toEqual([{ id: 8, nombre: 'Bodega', descripcion: 'Principal' }]);
    expect(res.medidas).toEqual([{ id: 9, codigo: '94', nombre: 'Unidad' }]);
    expect(res.proveedores).toEqual([{ id: 11, nombre: 'Proveedor S.A.', numero_documento: '900' }]);
    expect(res.atributos[0]).toEqual({
      id: 5,
      nombre: 'Talla',
      codigo: 'TALLA',
      descripcion: null,
      permite_multiples: true,
      genera_variante: true,
      obligatorio: false,
    });
    expect(res.atributosComponentes[0]).toEqual({
      id: 6,
      atributo_id: 5,
      nombre: 'S',
      codigo: 'S',
      valor: 'S',
      descripcion: null,
      orden: 1,
    });
    expect(mockQuery.mock.calls[0][1]).toEqual([2]);
    expect(categoriaRepo.find).toHaveBeenCalledWith({
      where: { empresaId: 2, estado: 'activo' },
      order: { nombre: 'ASC' },
    });
  });

  it('devuelve los atributos activos de la empresa para cualquier producto', async () => {
    for (const catalogo of [categoriaRepo, subcategoriaRepo, marcaRepo, impuestoRepo, listaPrecioRepo, atributoRepo, componenteRepo]) {
      catalogo.find.mockResolvedValue([]);
    }
    mockQuery.mockResolvedValue([]);
    await repo.getCatalogos(3);
    expect(atributoRepo.find).toHaveBeenCalledWith({ where: { empresaId: 3, estado: 'activo' }, order: { nombre: 'ASC' } });
    expect(componenteRepo.find).toHaveBeenCalledOnce();
  });

  it('getCatalogos envuelve los errores en InternalServerErrorException', async () => {
    catalogoConfigRepo.asegurarConfiguracionDianPorDefecto.mockResolvedValue(undefined);
    categoriaRepo.find.mockRejectedValue(new Error('boom'));
    subcategoriaRepo.find.mockResolvedValue([]);
    marcaRepo.find.mockResolvedValue([]);
    impuestoRepo.find.mockResolvedValue([]);
    listaPrecioRepo.find.mockResolvedValue([]);
    atributoRepo.find.mockResolvedValue([]);
    componenteRepo.find.mockResolvedValue([]);
    mockQuery.mockResolvedValue([]);

    await expect(repo.getCatalogos(1)).rejects.toThrow(InternalServerErrorException);
  });

  it('crearCategoria rechaza un nombre vacío', async () => {
    await expect(repo.crearCategoria({ nombre: '   ' })).rejects.toThrow(BadRequestException);
    expect(categoriaRepo.save).not.toHaveBeenCalled();
  });

  it('crearCategoria retorna la categoría existente sin volver a guardarla', async () => {
    categoriaRepo.findOne.mockResolvedValue({ id: '1', nombre: 'Ropa', estado: 'activo' });
    const res = await repo.crearCategoria({ nombre: 'Ropa' }, 2);
    expect(res).toEqual({ id: 1, nombre: 'Ropa', estado: 'activo', subcategorias: [] });
    expect(categoriaRepo.save).not.toHaveBeenCalled();
  });

  it('crearCategoria guarda una nueva categoría con nombre recortado', async () => {
    categoriaRepo.findOne.mockResolvedValue(null);
    categoriaRepo.save.mockResolvedValue({ id: 5, nombre: 'Ropa', estado: 'activo' });
    const res = await repo.crearCategoria({ nombre: '  Ropa  ' }, 2);
    expect(res.id).toBe(5);
    expect(categoriaRepo.save).toHaveBeenCalledWith({ empresaId: 2, nombre: 'Ropa', estado: 'activo' });
  });

  it('crearSubcategoria exige la categoría padre y el nombre', async () => {
    await expect(repo.crearSubcategoria({ categoria_id: 0, nombre: 'Camisas' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(repo.crearSubcategoria({ categoria_id: 3, nombre: '' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('crearSubcategoria guarda una nueva subcategoría', async () => {
    subcategoriaRepo.findOne.mockResolvedValue(null);
    subcategoriaRepo.save.mockResolvedValue({ id: 6, categoriaId: 3, nombre: 'Camisas', estado: 'activo' });
    const res = await repo.crearSubcategoria({ categoria_id: 3, nombre: 'Camisas' }, 1);
    expect(res).toEqual({ id: 6, categoria_id: 3, nombre: 'Camisas', estado: 'activo' });
    expect(subcategoriaRepo.save).toHaveBeenCalledWith({
      empresaId: 1,
      categoriaId: 3,
      nombre: 'Camisas',
      estado: 'activo',
    });
  });

  it('crearMarca valida el nombre y guarda una marca nueva', async () => {
    await expect(repo.crearMarca({ nombre: '' })).rejects.toThrow(BadRequestException);
    marcaRepo.findOne.mockResolvedValue(null);
    marcaRepo.save.mockResolvedValue({ id: 9, nombre: 'Nike', estado: 'activo' });
    const res = await repo.crearMarca({ nombre: 'Nike' }, 4);
    expect(res).toEqual({ id: 9, nombre: 'Nike', estado: 'activo' });
    expect(marcaRepo.save).toHaveBeenCalledWith({ empresaId: 4, nombre: 'Nike', estado: 'activo' });
  });

  it('crearImpuesto deriva el código del nombre y aplica valores por defecto', async () => {
    impuestoRepo.findOne.mockResolvedValue(null);
    impuestoRepo.save.mockResolvedValue({
      id: 3,
      codigo: 'IVA19',
      nombre: 'IVA 19%',
      porcentaje: 19,
      valor: 0,
      tipo: 'PORCENTAJE',
    });
    const res = await repo.crearImpuesto({ nombre: 'IVA 19%', porcentaje: 19 }, 1);
    expect(impuestoRepo.save).toHaveBeenCalledWith({
      empresaId: 1,
      codigo: 'IVA19',
      nombre: 'IVA 19%',
      porcentaje: 19,
      valor: 0,
      tipo: 'PORCENTAJE',
      estado: 'activo',
    });
    expect(res.codigo).toBe('IVA19');
  });

  it('crearImpuesto retorna el impuesto existente sin guardar', async () => {
    impuestoRepo.findOne.mockResolvedValue({
      id: '8',
      codigo: 'IVA19',
      nombre: 'IVA',
      porcentaje: 19,
      valor: null,
      tipo: 'PORCENTAJE',
    });
    const res = await repo.crearImpuesto({ nombre: 'IVA' }, 1);
    expect(res).toEqual({
      id: 8,
      codigo: 'IVA19',
      nombre: 'IVA',
      porcentaje: 19,
      valor: null,
      tipo: 'PORCENTAJE',
    });
    expect(impuestoRepo.save).not.toHaveBeenCalled();
  });

  it('crearListaPrecio valida el nombre y crea la lista', async () => {
    await expect(repo.crearListaPrecio({ nombre: '  ' })).rejects.toThrow(BadRequestException);
    listaPrecioRepo.findOne.mockResolvedValue(null);
    listaPrecioRepo.save.mockResolvedValue({ id: 2, nombre: 'Mayorista', estado: 'activo' });
    const res = await repo.crearListaPrecio({ nombre: 'Mayorista' }, 1);
    expect(res).toEqual({ id: 2, nombre: 'Mayorista', estado: 'activo' });
  });

  it('actualizarCategoria lanza NotFoundException si la categoría no existe', async () => {
    categoriaRepo.findOne.mockResolvedValue(null);
    await expect(repo.actualizarCategoria(1, { nombre: 'Nueva' }, 1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('actualizarCategoria rechaza un nombre vacío y un duplicado', async () => {
    categoriaRepo.findOne.mockResolvedValueOnce({ id: 1, nombre: 'Ropa', estado: 'activo' });
    await expect(repo.actualizarCategoria(1, { nombre: '   ' }, 1)).rejects.toThrow(
      BadRequestException,
    );

    categoriaRepo.findOne
      .mockResolvedValueOnce({ id: 1, nombre: 'Ropa', estado: 'activo' })
      .mockResolvedValueOnce({ id: 2, nombre: 'Calzado', estado: 'activo' });
    await expect(repo.actualizarCategoria(1, { nombre: 'Calzado' }, 1)).rejects.toThrow(
      BadRequestException,
    );
    expect(categoriaRepo.save).not.toHaveBeenCalled();
  });

  it('actualizarCategoria guarda el nombre y el estado actualizados', async () => {
    categoriaRepo.findOne.mockResolvedValueOnce({ id: 1, nombre: 'Ropa', estado: 'activo' });
    categoriaRepo.findOne.mockResolvedValueOnce(null);
    categoriaRepo.save.mockImplementation(async (c: any) => c);
    const res = await repo.actualizarCategoria(1, { nombre: 'Ropa Nueva', estado: 'inactivo' }, 1);
    expect(res).toEqual({ id: 1, nombre: 'Ropa Nueva', estado: 'inactivo' });
    expect(categoriaRepo.save).toHaveBeenCalledWith({ id: 1, nombre: 'Ropa Nueva', estado: 'inactivo' });
  });

  it('actualizarMarca lanza NotFoundException y actualiza cuando existe', async () => {
    marcaRepo.findOne.mockResolvedValueOnce(null);
    await expect(repo.actualizarMarca(99, { nombre: 'X' }, 1)).rejects.toThrow(NotFoundException);

    marcaRepo.findOne.mockResolvedValueOnce({ id: 2, nombre: 'Nike', estado: 'activo' });
    marcaRepo.findOne.mockResolvedValueOnce(null);
    marcaRepo.save.mockImplementation(async (m: any) => m);
    const res = await repo.actualizarMarca(2, { nombre: 'Asics' }, 1);
    expect(res).toEqual({ id: 2, nombre: 'Asics', estado: 'activo' });
  });

  it('actualizarListaPrecio lanza NotFoundException y actualiza cuando existe', async () => {
    listaPrecioRepo.findOne.mockResolvedValueOnce(null);
    await expect(repo.actualizarListaPrecio(99, { nombre: 'X' }, 1)).rejects.toThrow(
      NotFoundException,
    );

    listaPrecioRepo.findOne.mockResolvedValueOnce({ id: 4, nombre: 'General', estado: 'activo' });
    listaPrecioRepo.findOne.mockResolvedValueOnce(null);
    listaPrecioRepo.save.mockImplementation(async (l: any) => l);
    const res = await repo.actualizarListaPrecio(4, { nombre: 'Especial' }, 1);
    expect(res).toEqual({ id: 4, nombre: 'Especial', estado: 'activo' });
  });

  it('actualizarImpuesto lanza NotFoundException y normaliza valor null', async () => {
    impuestoRepo.findOne.mockResolvedValueOnce(null);
    await expect(repo.actualizarImpuesto(99, { nombre: 'X' }, 1)).rejects.toThrow(NotFoundException);

    impuestoRepo.findOne.mockResolvedValueOnce({
      id: 3,
      codigo: 'IVA19',
      nombre: 'IVA',
      porcentaje: 19,
      valor: 100,
      tipo: 'PORCENTAJE',
      estado: 'activo',
    });
    impuestoRepo.save.mockImplementation(async (i: any) => i);
    const res = await repo.actualizarImpuesto(3, { valor: 25 }, 1);
    expect(res.valor).toBe(25);
    expect(res.nombre).toBe('IVA');

    impuestoRepo.findOne.mockResolvedValueOnce({
      id: 3,
      codigo: 'EXCLUIDO',
      nombre: 'Excluido',
      porcentaje: 0,
      valor: 50,
      tipo: 'PORCENTAJE',
      estado: 'activo',
    });
    impuestoRepo.save.mockImplementation(async (i: any) => ({ ...i, valor: null }));
    const res2 = await repo.actualizarImpuesto(3, { estado: 'inactivo' }, 1);
    expect(res2.valor).toBeNull();
  });

  it('eliminarCategoria lanza NotFoundException si no existe', async () => {
    categoriaRepo.findOne.mockResolvedValue(null);
    await expect(repo.eliminarCategoria(1, 1)).rejects.toThrow(NotFoundException);
  });

  it('eliminarCategoria rechaza si tiene productos asociados', async () => {
    categoriaRepo.findOne.mockResolvedValue({ id: 1, nombre: 'Ropa', estado: 'activo' });
    mockQuery.mockResolvedValueOnce([{ total: 3 }]);

    await expect(repo.eliminarCategoria(1, 1)).rejects.toThrow(BadRequestException);
    expect(categoriaRepo.delete).not.toHaveBeenCalled();
    expect(mockQuery.mock.calls[0][1]).toEqual([1, 1]);
  });

  it('eliminarCategoria borra subcategorías y la categoría cuando no hay productos', async () => {
    categoriaRepo.findOne.mockResolvedValue({ id: 1, nombre: 'Ropa', estado: 'activo' });
    mockQuery.mockResolvedValueOnce([{ total: 0 }]).mockResolvedValueOnce([]);

    const res = await repo.eliminarCategoria(1, 2);

    expect(res.success).toBe(true);
    expect(res.id).toBe(1);
    expect(res.message).toContain('Ropa');
    expect(mockQuery.mock.calls[1][1]).toEqual([1, 2]);
    expect(categoriaRepo.delete).toHaveBeenCalledWith({ id: 1, empresaId: 2 });
  });

  it('eliminarMarca rechaza si tiene productos y elimina cuando está libre', async () => {
    marcaRepo.findOne.mockResolvedValue({ id: 2, nombre: 'Nike', estado: 'activo' });
    mockQuery.mockResolvedValueOnce([{ total: 5 }]);
    await expect(repo.eliminarMarca(2, 1)).rejects.toThrow(BadRequestException);

    marcaRepo.findOne.mockResolvedValue({ id: 2, nombre: 'Nike', estado: 'activo' });
    mockQuery.mockResolvedValueOnce([{ total: 0 }]);
    const res = await repo.eliminarMarca(2, 1);
    expect(res.success).toBe(true);
    expect(marcaRepo.delete).toHaveBeenCalledWith({ id: 2, empresaId: 1 });
  });

  it('eliminarListaPrecio rechaza si tiene asociaciones y elimina cuando está libre', async () => {
    listaPrecioRepo.findOne.mockResolvedValue({ id: 4, nombre: 'General', estado: 'activo' });
    mockQuery.mockResolvedValueOnce([{ total: 2 }]);
    await expect(repo.eliminarListaPrecio(4, 1)).rejects.toThrow(BadRequestException);

    listaPrecioRepo.findOne.mockResolvedValue({ id: 4, nombre: 'General', estado: 'activo' });
    mockQuery
      .mockResolvedValueOnce([{ total: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const res = await repo.eliminarListaPrecio(4, 1);
    expect(res.success).toBe(true);
    const delProductoLista = mockQuery.mock.calls.find(c =>
      String(c[0]).includes('DELETE FROM public.producto_lista_precio'),
    );
    const delPrecio = mockQuery.mock.calls.find(c =>
      String(c[0]).includes('DELETE FROM public.precio'),
    );
    expect(delProductoLista![1]).toEqual([4]);
    expect(delPrecio![1]).toEqual([4, 1]);
    expect(listaPrecioRepo.delete).toHaveBeenCalledWith({ id: 4, empresaId: 1 });
  });
});
