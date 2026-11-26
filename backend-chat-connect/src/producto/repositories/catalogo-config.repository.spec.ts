import { describe, beforeEach, it, expect, vi } from 'vitest';
import { InternalServerErrorException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { CatalogoConfigRepository } from './catalogo-config.repository.js';
import type { RetencionRepository } from './retencion.repository.js';

const makeRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
});

describe('CatalogoConfigRepository', () => {
  let repo: CatalogoConfigRepository;
  let impuestoRepo: ReturnType<typeof makeRepo>;
  let departamentoRepo: ReturnType<typeof makeRepo>;
  let ciudadRepo: ReturnType<typeof makeRepo>;
  const retencionRepo = { asegurarPorDefecto: vi.fn(), listar: vi.fn() };

  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    impuestoRepo = makeRepo();
    departamentoRepo = makeRepo();
    ciudadRepo = makeRepo();
    retencionRepo.asegurarPorDefecto.mockResolvedValue(undefined);
    retencionRepo.listar.mockResolvedValue([]);
    repo = new CatalogoConfigRepository(
      impuestoRepo as any,
      departamentoRepo as any,
      ciudadRepo as any,
      mockDataSource,
      retencionRepo as unknown as RetencionRepository,
    );
  });

  it('asegurarConfiguracionDianPorDefecto migra la medida e inserta los impuestos DIAN faltantes', async () => {
    mockQuery
      .mockResolvedValueOnce([]) // UPDATE medida
      .mockResolvedValueOnce([{ id_medida: 1 }]) // SELECT medida 94 existe
      .mockResolvedValueOnce([]); // UPDATE producto + DELETE medida
    impuestoRepo.findOne.mockResolvedValue(null);
    impuestoRepo.save.mockResolvedValue({});

    await repo.asegurarConfiguracionDianPorDefecto(3);

    expect(mockQuery).toHaveBeenCalledTimes(4);
    expect(mockQuery.mock.calls.every(c => c[1][0] === 3)).toBe(true);
    expect(impuestoRepo.findOne).toHaveBeenCalledTimes(6);
    expect(impuestoRepo.save).toHaveBeenCalledTimes(6);
    expect(impuestoRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: 3, codigo: 'IVA19', porcentaje: 19, tipo: 'PORCENTAJE' }),
    );
    expect(impuestoRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: 3, codigo: 'INC16', porcentaje: 16 }),
    );
  });

  it('asegurarConfiguracionDianPorDefecto inserta la medida 94 si no existe', async () => {
    mockQuery
      .mockResolvedValueOnce([]) // UPDATE medida
      .mockResolvedValueOnce([]) // SELECT medida -> vacío
      .mockResolvedValueOnce([]) // INSERT medida
      .mockResolvedValueOnce([]) // UPDATE producto
      .mockResolvedValueOnce([]); // DELETE medida
    impuestoRepo.findOne.mockResolvedValue({ id: 1 });

    await repo.asegurarConfiguracionDianPorDefecto(1);

    expect(mockQuery).toHaveBeenCalledTimes(5);
    const insertCall = mockQuery.mock.calls.find(c => String(c[0]).includes('INSERT INTO public.medida'));
    expect(insertCall).toBeTruthy();
    expect(insertCall![1]).toEqual([1]);
    // impuestos ya existentes -> no se guardan
    expect(impuestoRepo.save).not.toHaveBeenCalled();
  });

  it('asegurarConfiguracionDianPorDefecto captura los errores sin relanzarlos', async () => {
    mockQuery.mockRejectedValue(new Error('db caída'));
    impuestoRepo.findOne.mockResolvedValue(null);

    await expect(repo.asegurarConfiguracionDianPorDefecto(1)).resolves.toBeUndefined();
  });

  it('getCatalogosConfiguracion consolida y mapea categorías, marcas, listas, impuestos y geografía', async () => {
    const spy = vi
      .spyOn(repo, 'asegurarConfiguracionDianPorDefecto')
      .mockResolvedValue(undefined);

    mockQuery
      .mockResolvedValueOnce([{ id: 1, nombre: 'Ropa', estado: 'activo', total_productos: 3 }])
      .mockResolvedValueOnce([{ id: 2, nombre: 'Adidas', estado: 'activo', total_productos: '4' }])
      .mockResolvedValueOnce([{ id: 3, nombre: 'General', estado: 'activo', total_productos: null }]);
    impuestoRepo.find.mockResolvedValue([
      { id: '5', codigo: 'IVA19', nombre: 'IVA', porcentaje: '19', valor: null, tipo: 'PORCENTAJE', estado: 'activo' },
    ]);
    departamentoRepo.find.mockResolvedValue([{ id: 6, codigo: '05', nombre: 'Antioquia' }]);
    ciudadRepo.find.mockResolvedValue([{ id: 7, idDepartamento: 6, codigo: '05001', nombre: 'Medellín' }]);
    const retenciones = [
      { id: 8, codigo: 'IVA-PRUEBA', porcentaje: 15, base_calculo: 'IVA', base_minima_uvt: 2, seleccionable: true, estado: 'activo' },
      { id: 9, codigo: 'REF-PRUEBA', porcentaje: null, base_calculo: 'ESPECIAL', seleccionable: false, estado: 'inactivo' },
    ];
    retencionRepo.listar.mockResolvedValue(retenciones);

    const res = await repo.getCatalogosConfiguracion(4);

    expect(spy).toHaveBeenCalledWith(4);
    expect(retencionRepo.asegurarPorDefecto).toHaveBeenCalledExactlyOnceWith(4);
    expect(retencionRepo.listar).toHaveBeenCalledExactlyOnceWith(4);
    expect(retencionRepo.asegurarPorDefecto.mock.invocationCallOrder[0]).toBeLessThan(spy.mock.invocationCallOrder[0]);
    expect(spy.mock.invocationCallOrder[0]).toBeLessThan(retencionRepo.listar.mock.invocationCallOrder[0]);
    expect(res.retenciones).toEqual(retenciones);
    expect(res.categorias[0]).toEqual({ id: 1, nombre: 'Ropa', estado: 'activo', total_productos: 3 });
    expect(res.marcas[0].total_productos).toBe(4);
    expect(res.listasPrecios[0].total_productos).toBe(0);
    expect(res.impuestos[0]).toEqual({
      id: 5,
      codigo: 'IVA19',
      nombre: 'IVA',
      porcentaje: 19,
      valor: null,
      tipo: 'PORCENTAJE',
      estado: 'activo',
    });
    expect(res.departamentos[0]).toEqual({ id: 6, codigo: '05', nombre: 'Antioquia' });
    expect(res.ciudades[0]).toEqual({
      id: 7,
      id_departamento: 6,
      codigo: '05001',
      nombre: 'Medellín',
    });
    expect(mockQuery.mock.calls[0][1]).toEqual([4]);
    expect(impuestoRepo.find).toHaveBeenCalledWith({
      where: { empresaId: 4 },
      order: { nombre: 'ASC' },
    });
  });

  it('getCatalogosConfiguracion convierte un valor de impuesto presente a número', async () => {
    vi.spyOn(repo, 'asegurarConfiguracionDianPorDefecto').mockResolvedValue(undefined);
    mockQuery.mockResolvedValue([]);
    impuestoRepo.find.mockResolvedValue([
      { id: 9, codigo: 'INC8', nombre: 'Impoconsumo', porcentaje: 8, valor: '1500', tipo: 'FIJO', estado: 'activo' },
    ]);
    departamentoRepo.find.mockResolvedValue([]);
    ciudadRepo.find.mockResolvedValue([]);

    const res = await repo.getCatalogosConfiguracion(1);
    expect(res.impuestos[0].valor).toBe(1500);
  });

  it('getCatalogosConfiguracion lanza InternalServerErrorException si falla una consulta', async () => {
    vi.spyOn(repo, 'asegurarConfiguracionDianPorDefecto').mockResolvedValue(undefined);
    mockQuery.mockRejectedValue(new Error('boom'));
    impuestoRepo.find.mockResolvedValue([]);
    departamentoRepo.find.mockResolvedValue([]);
    ciudadRepo.find.mockResolvedValue([]);

    await expect(repo.getCatalogosConfiguracion(1)).rejects.toThrow(InternalServerErrorException);
  });
});
