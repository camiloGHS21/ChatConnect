import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { RetencionRepository } from './retencion.repository.js';
import {
  ImpuestoModel,
  DepartamentoModel,
  CiudadModel,
} from '../models/producto.model.js';

@Injectable()
export class CatalogoConfigRepository {
  private readonly logger = new Logger(CatalogoConfigRepository.name);

  constructor(
    @InjectRepository(ImpuestoModel)
    private readonly impuestoRepo: Repository<ImpuestoModel>,

    @InjectRepository(DepartamentoModel)
    private readonly departamentoRepo: Repository<DepartamentoModel>,

    @InjectRepository(CiudadModel)
    private readonly ciudadRepo: Repository<CiudadModel>,

    private readonly dataSource: DataSource,
    private readonly retencionRepo: RetencionRepository,
  ) { }

  /**
   * Garantiza que cada empresa tenga los impuestos oficiales de la DIAN por defecto
   * y la unidad de medida con código 94 de la DIAN.
   */
  async asegurarConfiguracionDianPorDefecto(empresaId = 1): Promise<void> {
    try {
      // Las demás medidas y la medida de cada producto son de la empresa: aquí no se tocan.
      await this.dataSource.query(
        `UPDATE public.medida SET codigo = '94', nombre = 'Unidad', estado = 'activo'
          WHERE empresa_id = $1 AND codigo = 'UND'
            AND NOT EXISTS (SELECT 1 FROM public.medida m WHERE m.empresa_id = $1 AND m.codigo = '94');`,
        [empresaId],
      );
      await this.dataSource.query(
        `INSERT INTO public.medida (id_medida, empresa_id, codigo, nombre, estado)
         SELECT setval(pg_get_serial_sequence('public.medida', 'id_medida'), (SELECT COALESCE(MAX(id_medida), 0) FROM public.medida) + 1),
                $1, '94', 'Unidad', 'activo'
          WHERE NOT EXISTS (SELECT 1 FROM public.medida WHERE empresa_id = $1 AND codigo = '94');`,
        [empresaId],
      );

      const dianTaxes = [
        { codigo: 'IVA19', nombre: 'IVA General 19%', porcentaje: 19.00, tipo: 'PORCENTAJE' },
        { codigo: 'IVA5', nombre: 'IVA Diferencial 5%', porcentaje: 5.00, tipo: 'PORCENTAJE' },
        { codigo: 'IVA0', nombre: 'Exento de IVA 0%', porcentaje: 0.00, tipo: 'PORCENTAJE' },
        { codigo: 'EXCLUIDO', nombre: 'Excluido de IVA', porcentaje: 0.00, tipo: 'PORCENTAJE' },
        { codigo: 'INC8', nombre: 'Impoconsumo 8%', porcentaje: 8.00, tipo: 'PORCENTAJE' },
        { codigo: 'INC16', nombre: 'Impoconsumo 16%', porcentaje: 16.00, tipo: 'PORCENTAJE' },
      ];

      for (const t of dianTaxes) {
        const existing = await this.impuestoRepo.findOne({
          where: { empresaId, codigo: t.codigo },
        });
        if (!existing) {
          await this.impuestoRepo.save({
            empresaId,
            codigo: t.codigo,
            nombre: t.nombre,
            porcentaje: t.porcentaje,
            valor: undefined,
            tipo: t.tipo,
            estado: 'activo',
          });
        }
      }
    } catch (err: any) {
      this.logger.warn(`Error asegurando configuración DIAN para empresa ${empresaId}: ${err.message}`);
    }
  }

  /** Atributos de la empresa con sus opciones y cuántos productos los tienen asociados. */
  private async listarAtributos(empresaId: number) {
    const filas = await this.dataSource.query(
      `SELECT a.id_atributo::int AS id, a.nombre,
              (SELECT COUNT(*)::int FROM public.producto_atributo pa
                WHERE pa.atributo_id = a.id_atributo AND pa.estado = 'activo') AS total_productos,
              COALESCE((SELECT JSON_AGG(JSON_BUILD_OBJECT(
                  'id_atributo_componente', c.id_atributo_componente::int, 'nombre', c.nombre,
                  'valor', c.valor, 'codigo', c.codigo, 'orden', c.orden)
                  ORDER BY c.orden, c.id_atributo_componente)
                FROM public.atributo_componente c
               WHERE c.atributo_id = a.id_atributo AND c.estado = 'activo'), '[]'::json) AS componentes
         FROM public.atributo a
        WHERE a.empresa_id = $1 AND a.estado = 'activo'
        ORDER BY a.nombre`,
      [empresaId],
    );
    return (filas || []).map((a: any) => ({ ...a, id_atributo: a.id }));
  }

  /**
   * Obtiene la estructura consolidada para la vista de configuración de catálogos.
   */
  async getCatalogosConfiguracion(empresaId = 1) {
    try {
      await this.retencionRepo.asegurarPorDefecto(empresaId);
      await this.asegurarConfiguracionDianPorDefecto(empresaId);
      const [categoriasRaw, marcasRaw, listasPreciosRaw, impuestos, departamentos, ciudades, retenciones, atributos] = await Promise.all([
        this.dataSource.query(
          `SELECT c.id_categoria AS id, c.nombre, c.estado,
                  COUNT(p.id_producto)::int AS total_productos
           FROM public.categoria c
           LEFT JOIN public.producto p ON p.categoria_id = c.id_categoria AND p.empresa_id = c.empresa_id
           WHERE c.empresa_id = $1
           GROUP BY c.id_categoria, c.nombre, c.estado
           ORDER BY c.nombre ASC;`,
          [empresaId],
        ),
        this.dataSource.query(
          `SELECT m.id_marca AS id, m.nombre, m.estado,
                  COUNT(p.id_producto)::int AS total_productos
           FROM public.marca m
           LEFT JOIN public.producto p ON p.marca_id = m.id_marca AND p.empresa_id = m.empresa_id
           WHERE m.empresa_id = $1
           GROUP BY m.id_marca, m.nombre, m.estado
           ORDER BY m.nombre ASC;`,
          [empresaId],
        ),
        this.dataSource.query(
          `SELECT lp.id_lista_precio AS id, lp.nombre, lp.estado,
                  COUNT(plp.id_producto_lista_precio)::int AS total_productos
           FROM public.lista_precio lp
           LEFT JOIN public.producto_lista_precio plp ON plp.lista_precio_id = lp.id_lista_precio
           WHERE lp.empresa_id = $1
           GROUP BY lp.id_lista_precio, lp.nombre, lp.estado
           ORDER BY lp.nombre ASC;`,
          [empresaId],
        ),
        this.impuestoRepo.find({ where: { empresaId }, order: { nombre: 'ASC' } }),
        this.departamentoRepo.find({ where: { estado: 'activo' }, order: { nombre: 'ASC' } }),
        this.ciudadRepo.find({ where: { estado: 'activo' }, order: { nombre: 'ASC' } }),
        this.retencionRepo.listar(empresaId),
        this.listarAtributos(empresaId),
      ]);

      return {
        atributos,
        retenciones,
        categorias: categoriasRaw.map((c: any) => ({
          id: Number(c.id),
          nombre: c.nombre,
          estado: c.estado,
          total_productos: Number(c.total_productos) || 0,
        })),
        marcas: marcasRaw.map((m: any) => ({
          id: Number(m.id),
          nombre: m.nombre,
          estado: m.estado,
          total_productos: Number(m.total_productos) || 0,
        })),
        listasPrecios: listasPreciosRaw.map((l: any) => ({
          id: Number(l.id),
          nombre: l.nombre,
          estado: l.estado,
          total_productos: Number(l.total_productos) || 0,
        })),
        impuestos: impuestos.map(i => ({
          id: Number(i.id),
          codigo: i.codigo,
          nombre: i.nombre,
          porcentaje: Number(i.porcentaje) || 0,
          valor: i.valor === null || i.valor === undefined ? null : Number(i.valor),
          tipo: i.tipo,
          estado: i.estado,
        })),
        departamentos: departamentos.map(d => ({ id: Number(d.id), codigo: d.codigo, nombre: d.nombre })),
        ciudades: ciudades.map(c => ({
          id: Number(c.id),
          id_departamento: Number(c.idDepartamento),
          codigo: c.codigo,
          nombre: c.nombre,
        })),
      };
    } catch (error: any) {
      this.logger.error(`Error al obtener catálogos de configuración: ${error.message}`, error.stack);
      throw new InternalServerErrorException('Error al cargar los catálogos de configuración');
    }
  }
}
