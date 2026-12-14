import { describe, beforeEach, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { AtributoModel } from '../models/producto.model.js';
import { GeografiaProveedorRepository } from './geografia-proveedor.repository.js';

const borrador_id = '714b3c78-9dfc-43fe-a6cc-9e2382ceb5ba';
const makeRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
});

describe('GeografiaProveedorRepository', () => {
  let repo: GeografiaProveedorRepository;
  let departamentoRepo: ReturnType<typeof makeRepo>;
  let ciudadRepo: ReturnType<typeof makeRepo>;
  let atributoRepo: ReturnType<typeof makeRepo>;
  let componenteRepo: ReturnType<typeof makeRepo>;

  const mockQuery = vi.fn();
  const mockDataSource = {
    query: mockQuery,
    transaction: async (work: (manager: unknown) => Promise<unknown>) =>
      work({ getRepository: (model: unknown) => model === AtributoModel ? atributoRepo : componenteRepo }),
  } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    departamentoRepo = makeRepo();
    ciudadRepo = makeRepo();
    atributoRepo = makeRepo();
    componenteRepo = makeRepo();
    repo = new GeografiaProveedorRepository(
      departamentoRepo as any,
      ciudadRepo as any,
      atributoRepo as any,
      componenteRepo as any,
      mockDataSource,
    );
  });

  it('getDepartamentos mapea los departamentos activos', async () => {
    departamentoRepo.find.mockResolvedValue([{ id: '5', codigo: '05', nombre: 'Antioquia' }]);
    const res = await repo.getDepartamentos();
    expect(departamentoRepo.find).toHaveBeenCalledWith({
      where: { estado: 'activo' },
      order: { nombre: 'ASC' },
    });
    expect(res).toEqual([{ id: 5, codigo: '05', nombre: 'Antioquia' }]);
  });

  it('getCiudades sin departamento filtra solo por estado activo', async () => {
    ciudadRepo.find.mockResolvedValue([{ id: '7', idDepartamento: '5', codigo: '05001', nombre: 'Medellín' }]);
    const res = await repo.getCiudades();
    expect(ciudadRepo.find).toHaveBeenCalledWith({
      where: { estado: 'activo' },
      order: { nombre: 'ASC' },
    });
    expect(res).toEqual([{ id: 7, id_departamento: 5, codigo: '05001', nombre: 'Medellín' }]);
  });

  it('getCiudades con departamento agrega el filtro idDepartamento', async () => {
    ciudadRepo.find.mockResolvedValue([]);
    await repo.getCiudades(5);
    expect(ciudadRepo.find).toHaveBeenCalledWith({
      where: { idDepartamento: 5, estado: 'activo' },
      order: { nombre: 'ASC' },
    });
  });

  it('crearDepartamento exige el nombre', async () => {
    await expect(repo.crearDepartamento({ nombre: '   ' })).rejects.toThrow(BadRequestException);
    expect(departamentoRepo.save).not.toHaveBeenCalled();
  });

  it('crearDepartamento retorna el existente si el código ya está registrado', async () => {
    departamentoRepo.findOne.mockResolvedValue({ id: '5', codigo: 'VALLE', nombre: 'Valle' });
    const res = await repo.crearDepartamento({ codigo: 'valle', nombre: 'Valle del Cauca' });
    expect(res).toEqual({ id: 5, codigo: 'VALLE', nombre: 'Valle' });
    expect(departamentoRepo.save).not.toHaveBeenCalled();
  });

  it('crearDepartamento deriva el código del nombre y guarda el nuevo', async () => {
    departamentoRepo.findOne.mockResolvedValue(null);
    departamentoRepo.save.mockResolvedValue({ id: 8, codigo: 'VALLEDELCAUCA', nombre: 'Valle del Cauca' });
    const res = await repo.crearDepartamento({ nombre: 'Valle del Cauca' });
    expect(departamentoRepo.save).toHaveBeenCalledWith({
      codigo: 'VALLEDELCAUCA',
      nombre: 'Valle del Cauca',
      estado: 'activo',
    });
    expect(res.id).toBe(8);
  });

  it('crearCiudad exige departamento y nombre', async () => {
    await expect(repo.crearCiudad({ id_departamento: 0, nombre: 'Cali' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(repo.crearCiudad({ id_departamento: 5, nombre: '' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('crearCiudad lanza BadRequestException si el departamento no existe', async () => {
    departamentoRepo.findOne.mockResolvedValue(null);
    await expect(repo.crearCiudad({ id_departamento: 5, nombre: 'Cali' })).rejects.toThrow(
      BadRequestException,
    );
    expect(ciudadRepo.save).not.toHaveBeenCalled();
  });

  it('crearCiudad retorna la existente y crea cuando no lo está', async () => {
    departamentoRepo.findOne.mockResolvedValue({ id: 5, nombre: 'Valle' });
    ciudadRepo.findOne.mockResolvedValueOnce({ id: 9, idDepartamento: 5, codigo: 'CALI', nombre: 'Cali' });
    const existente = await repo.crearCiudad({ id_departamento: 5, nombre: 'Cali' });
    expect(existente).toEqual({ id: 9, id_departamento: 5, codigo: 'CALI', nombre: 'Cali' });
    expect(ciudadRepo.save).not.toHaveBeenCalled();

    departamentoRepo.findOne.mockResolvedValue({ id: 5, nombre: 'Valle' });
    ciudadRepo.findOne.mockResolvedValueOnce(null);
    ciudadRepo.save.mockResolvedValue({ id: 10, idDepartamento: 5, codigo: 'CALI', nombre: 'Cali' });
    const creada = await repo.crearCiudad({ id_departamento: 5, nombre: 'Cali' });
    expect(ciudadRepo.save).toHaveBeenCalledWith({
      idDepartamento: 5,
      codigo: 'CALI',
      nombre: 'Cali',
      estado: 'activo',
    });
    expect(creada.id).toBe(10);
  });

  it('crearProveedor exige nombre/apellido en persona natural y razón social en jurídica', async () => {
    await expect(repo.crearProveedor({ tipo_persona: 'natural', nombre: '', apellido: '' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      repo.crearProveedor({ tipo_persona: 'juridica', razon_social: '', nombre: '' }),
    ).rejects.toThrow(BadRequestException);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('crearProveedor retorna el proveedor existente sin insertarlo', async () => {
    mockQuery.mockResolvedValueOnce([
      { id: '7', nombre: 'Proveedor X', numero_documento: '900', estado: 'activo' },
    ]);
    const res = await repo.crearProveedor(
      { tipo_persona: 'natural', nombre: 'Juan', apellido: 'Pérez', numero_documento: '900' },
      1,
    );
    expect(res).toEqual({ id: 7, nombre: 'Proveedor X', numero_documento: '900', estado: 'activo' });
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('crearProveedor inserta y resuelve los nombres de departamento y ciudad', async () => {
    mockQuery
      .mockResolvedValueOnce([]) // búsqueda de duplicados
      .mockResolvedValueOnce([
        { id: 55, nombre: 'Juan Pérez', numero_documento: '123', estado: 'activo' },
      ]);
    departamentoRepo.findOne.mockResolvedValue({ id: 5, nombre: 'Valle' });
    ciudadRepo.findOne.mockResolvedValue({ id: 9, nombre: 'Cali' });

    const res = await repo.crearProveedor(
      {
        tipo_persona: 'natural',
        nombre: 'Juan',
        apellido: 'Pérez',
        numero_documento: '123',
        id_departamento: 5,
        id_ciudad: 9,
      },
      2,
    );

    expect(res.id).toBe(55);
    const [sql, params] = mockQuery.mock.calls[1];
    expect(sql).toContain('INSERT INTO public.tercero');
    expect(params).toEqual([
      2,
      'natural',
      'proveedor',
      'CC',
      '123',
      null,
      'Juan',
      'Pérez',
      null,
      null,
      null,
      null,
      5,
      9,
      'Valle',
      'Cali',
      null,
    ]);
  });

  it('crearProveedor normaliza tipo_tercero y aplica NIT por defecto en jurídica', async () => {
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: 60, nombre: 'Empresa SAS', numero_documento: null, estado: 'activo' },
    ]);

    await repo.crearProveedor({ tipo_persona: 'juridica', razon_social: 'Empresa SAS', tipo_tercero: 'CLIENTE' });

    const [, params] = mockQuery.mock.calls[1];
    expect(params[2]).toBe('cliente');
    expect(params[3]).toBe('NIT');
    expect(params[8]).toBe('Empresa SAS');
  });

  it('crearAtributo exige el nombre', async () => {
    await expect(repo.crearAtributo({ nombre: '' })).rejects.toThrow(BadRequestException);
    expect(atributoRepo.save).not.toHaveBeenCalled();
  });

  it('crearAtributo retorna el existente con sus componentes activos', async () => {
    atributoRepo.findOne.mockResolvedValue({
      id: '3', borradorId: borrador_id,
      nombre: 'Talla',
      codigo: 'TALLA',
      estado: 'activo',
      descripcion: null,
      permiteMultiples: true,
      generaVariante: true,
      obligatorio: false,
    });
    componenteRepo.find.mockResolvedValue([
      { id: 6, atributoId: 3, nombre: 'S', codigo: 'S', valor: 'S', orden: 1 },
    ]);

    const res = await repo.crearAtributo({ borrador_id, nombre: 'Talla' }, 1);
    expect(res.id).toBe(3);
    expect(res.componentes).toEqual([
      { id: 6, atributo_id: 3, nombre: 'S', codigo: 'S', valor: 'S', orden: 1 },
    ]);
    expect(atributoRepo.save).not.toHaveBeenCalled();
  });

  it('crearAtributo crea el atributo con sus componentes rápidos', async () => {
    atributoRepo.findOne.mockResolvedValue(null);
    atributoRepo.save.mockResolvedValue({
      id: 20,
      nombre: 'Color',
      codigo: 'COLOR',
      descripcion: null,
      permiteMultiples: true,
      generaVariante: true,
      obligatorio: false,
    });
    componenteRepo.save.mockImplementation(async (c: any) => ({ id: 100 + c.orden, ...c }));

    const res = await repo.crearAtributo(
      { borrador_id, nombre: 'Color', componentes_rapidos: 'Rojo, Verde, Azul' },
      1,
    );

    expect(atributoRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: 1, nombre: 'Color', codigo: 'COLOR', estado: 'activo' }),
    );
    expect(componenteRepo.save).toHaveBeenCalledTimes(3);
    expect(res.componentes).toHaveLength(3);
    expect(res.componentes[0]).toEqual({
      id: 101,
      atributo_id: 20,
      nombre: 'Rojo',
      codigo: 'ROJO',
      valor: 'Rojo',
      orden: 1,
    });
  });

  it('distingue nombres con el mismo prefijo y asigna códigos únicos a las opciones', async () => {
    atributoRepo.findOne.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 7, nombre: 'Material exterior', codigo: 'MATERI' })
      .mockResolvedValueOnce(null);
    atributoRepo.save.mockImplementation(async data => ({ id: 8, ...data }));
    componenteRepo.save.mockImplementation(async data => ({ id: 30 + data.orden, ...data }));
    const res = await repo.crearAtributo({
      borrador_id, nombre: 'Material interior', componentes_rapidos: 'Cuero liso, Cuero mate, CUERO LISO',
    }, 6);

    expect(atributoRepo.findOne).toHaveBeenNthCalledWith(2, { where: { empresaId: 6, codigo: 'MATERI' } });
    expect(res).toMatchObject({ id: 8, nombre: 'Material interior', codigo: 'MATERI2' });
    expect(res.componentes.map(c => c.codigo)).toEqual(['CUER', 'CUER2']);
  });

  it('rechaza crear atributos sin producto o borrador', async () => {
    atributoRepo.findOne.mockResolvedValue({ id: 3, estado: 'inactivo' });
    await expect(repo.crearAtributo({ nombre: 'Acabado' }, 4)).rejects.toThrow(/borrador/);
    expect(atributoRepo.save).not.toHaveBeenCalled();
  });

  it('elimina solo un atributo sin asociar perteneciente al producto o al borrador', async () => {
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id_atributo: '34' }]);
    await expect(repo.eliminarAtributo(34, { producto_id: 4 }, 7)).rejects.toThrow(/eliminar/);
    expect(mockQuery.mock.calls[0][1]).toEqual([7, 34, 4, null]);
    expect(await repo.eliminarAtributo(34, { borrador_id }, 7)).toEqual({ id: 34 });
    expect(mockQuery.mock.calls[1][1]).toEqual([7, 34, null, borrador_id]);
  });

  it('crearComponente exige atributo padre y nombre', async () => {
    await expect(repo.crearComponente({ atributo_id: 0, nombre: 'S' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(repo.crearComponente({ borrador_id, atributo_id: 3, nombre: '' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('crearComponente retorna el existente y crea uno nuevo con orden por defecto', async () => {
    atributoRepo.findOne.mockResolvedValue({ id: 3 });
    componenteRepo.findOne.mockResolvedValueOnce({
      id: 6,
      atributoId: 3,
      nombre: 'S',
      codigo: 'S',
      valor: 'S',
      orden: 1,
    });
    const existente = await repo.crearComponente({ borrador_id, atributo_id: 3, nombre: 'S' }, 1);
    expect(existente.id).toBe(6);
    expect(componenteRepo.save).not.toHaveBeenCalled();

    componenteRepo.findOne.mockResolvedValueOnce(null);
    componenteRepo.save.mockResolvedValue({ id: 7, atributoId: 3, nombre: 'M', codigo: 'M', valor: 'M', orden: 99 });
    const nuevo = await repo.crearComponente({ borrador_id, atributo_id: 3, nombre: 'M' }, 2);
    expect(componenteRepo.save).toHaveBeenCalledWith({
      empresaId: 2,
      atributoId: 3,
      nombre: 'M',
      codigo: 'M',
      valor: 'M',
      orden: 99,
      estado: 'activo',
    });
    expect(nuevo.id).toBe(7);
  });
});
