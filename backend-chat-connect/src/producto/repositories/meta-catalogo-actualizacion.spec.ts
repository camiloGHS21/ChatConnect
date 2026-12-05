import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaSyncRepository } from './meta-sync.repository.js';
import { MetaCatalogRepository } from './meta-catalog.repository.js';
import { crearMetaSimulado } from '../../../test/test-utils/meta-simulado.js';

const producto = {
  id_producto: 7,
  codigo_interno: 'COD-7',
  referencia_principal: 'REF-7',
  nombre: 'Taladro',
  precio_base: 80000,
  precio_impuesto: 95000,
  disponible: 6,
};

const variante = (id: number, extra: Record<string, unknown>) => ({
  id_producto_variante: id,
  sku: null,
  referencia: null,
  precio: null,
  estado: 'activo',
  componentes: [],
  disponible: 0,
  ...extra,
});

const variantes = () => [
  variante(1, { sku: 'TAL-110', precio: 100000, disponible: 6 }),
  variante(2, { referencia: 'TAL-220', precio: 120000 }),
  variante(3, {}),
];

describe('Actualización de artículos en el catálogo de Meta', () => {
  const query = vi.fn();
  let meta: ReturnType<typeof crearMetaSimulado>;
  let filasVariantes: Record<string, unknown>[];
  let sync: MetaSyncRepository;

  const dataSource = { query } as unknown as DataSource;
  const publicar = (...ids: string[]) => meta.articulos.push(...ids.map((id) => ({ id: `FB-${id}`, retailer_id: id })));
  const consultas = (fragmento: string) => query.mock.calls.filter(([sql]) => String(sql).includes(fragmento));

  beforeEach(() => {
    vi.stubEnv('META_PERMANENT_TOKEN', 'token-ficticio');
    vi.stubEnv('META_API_VERSION', 'v21.0');
    meta = crearMetaSimulado();
    vi.stubGlobal('fetch', meta.fetch);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    filasVariantes = [];
    query.mockReset().mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.canal')) return [{ catalog_id: 'CAT' }];
      // Como PostgreSQL: `disponible` por variante solo llega si la consulta lo pide.
      if (sql.includes('FROM public.producto_variante v')) {
        return sql.includes('AS disponible') ? filasVariantes : filasVariantes.map(({ disponible: _, ...v }) => v);
      }
      if (sql.includes('FROM public.producto p')) return [producto];
      if (sql.includes('FROM public.producto_imagen')) return [{ id: 1, url: 'https://img/a.jpg' }];
      return [];
    });
    sync = new MetaSyncRepository(dataSource);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('al editar', () => {
    it('actualiza cada variante con su nombre, precio y disponibilidad, aunque esté en otra página', async () => {
      filasVariantes = variantes();
      publicar('OTRO-1', 'OTRO-2', 'TAL-110', 'OTRO-3', 'TAL-220', 'REF-7-VAR-3');

      await sync.sincronizarDiferencialMeta(producto, 1);

      expect(meta.envios()).toEqual({
        'FB-TAL-110': { name: 'Taladro (TAL-110)', price: 10000000, currency: 'COP', availability: 'in stock' },
        'FB-TAL-220': { name: 'Taladro', price: 12000000, currency: 'COP', availability: 'out of stock' },
        'FB-REF-7-VAR-3': { name: 'Taladro', price: 9500000, currency: 'COP', availability: 'out of stock' },
      });
    });

    it('actualiza un producto simple publicado en la segunda página', async () => {
      publicar('OTRO-1', 'OTRO-2', 'REF-7');

      await sync.sincronizarDiferencialMeta(producto, 1);

      expect(meta.envios()).toEqual({
        'FB-REF-7': { name: 'Taladro', price: 9500000, currency: 'COP', availability: 'in stock' },
      });
    });

    it('marca agotada la variante retirada que sigue publicada', async () => {
      filasVariantes = [variantes()[0], variante(4, { sku: 'TAL-VIEJO', estado: 'inactivo', disponible: 9 })];
      publicar('TAL-110', 'TAL-VIEJO');

      await sync.sincronizarDiferencialMeta(producto, 1);

      expect(meta.envios()['FB-TAL-VIEJO']).toEqual({ availability: 'out of stock' });
    });

    it('registra el rechazo de Meta y sigue con las demás variantes', async () => {
      filasVariantes = variantes();
      publicar('TAL-110', 'TAL-220');
      meta.rechazar('FB-TAL-110', 'Precio inválido');

      await sync.sincronizarDiferencialMeta(producto, 1);

      expect(meta.envios()).toHaveProperty('FB-TAL-220');
      const [[sql, params]] = consultas("meta_sync_status = 'error'");
      expect(sql).toContain('UPDATE public.producto');
      expect(params).toEqual(['Actualización en Meta: TAL-110: Precio inválido', 7]);
      expect(Logger.prototype.warn).toHaveBeenCalledWith(expect.stringContaining('Precio inválido'));
    });

    it('registra el rechazo al leer el catálogo y no envía nada', async () => {
      meta.rechazar('products', 'Token vencido');

      await sync.sincronizarDiferencialMeta(producto, 1);

      expect(meta.envios()).toEqual({});
      expect(consultas("meta_sync_status = 'error'")[0][1]).toEqual(['Actualización en Meta: Token vencido', 7]);
    });

    it('al actualizar sin rechazos limpia solo el error de una actualización anterior', async () => {
      publicar('REF-7');

      await sync.sincronizarDiferencialMeta(producto, 1);

      const [[sql, params]] = consultas("meta_sync_status = 'sincronizado'");
      expect(sql).toContain('meta_sync_error LIKE');
      expect(params).toEqual([7, 'Actualización en Meta:%']);
    });

    it('no envía el token a una página siguiente fuera de Meta', async () => {
      meta.paginaSiguiente = 'https://atacante.example.com/robar';
      publicar('OTRO-1', 'OTRO-2', 'REF-7');

      await sync.sincronizarDiferencialMeta(producto, 1);

      expect(meta.fetch.mock.calls.every(([url]) => String(url).startsWith('https://graph.facebook.com/'))).toBe(true);
      expect(consultas("meta_sync_status = 'error'")).toHaveLength(1);
    });
  });

  describe('sincronización completa', () => {
    const contexto = { metaToken: 'tok', businessId: 'biz', apiVersion: 'v21.0', catalogId: 'CAT' };

    it('publica cada variante con sus propias unidades y actualiza las de otras páginas', async () => {
      filasVariantes = variantes();
      publicar('OTRO-1', 'OTRO-2', 'TAL-110', 'TAL-220', 'REF-7-VAR-3');

      await expect(sync.sincronizarConMetaCatalog(7, 1, contexto)).resolves.toMatchObject({ success: true });

      const envios = meta.envios();
      expect(envios['FB-TAL-110'].availability).toBe('in stock');
      expect(envios['FB-TAL-220'].availability).toBe('out of stock');
      expect(envios['FB-REF-7-VAR-3'].availability).toBe('out of stock');
      expect(envios).not.toHaveProperty('products');
    });

    it('no publica nada si no puede leer el catálogo', async () => {
      meta.rechazar('products', 'Token vencido');

      await expect(sync.sincronizarConMetaCatalog(7, 1, contexto)).resolves.toEqual({
        success: false,
        error: 'Token vencido',
      });
      expect(meta.envios()).toEqual({});
    });

    it('continúa si Meta no deja leer los grupos de productos', async () => {
      publicar('REF-7');
      meta.rechazar('product_groups', 'Sin permiso');

      await expect(sync.sincronizarConMetaCatalog(7, 1, contexto)).resolves.toMatchObject({ success: true });
      expect(meta.envios()).toHaveProperty('FB-REF-7');
    });
  });

  describe('sincronización por lote', () => {
    const sincronizar = vi.fn();
    const lote = () => new MetaCatalogRepository(dataSource, { sincronizarConMetaCatalog: sincronizar } as any);

    beforeEach(() => {
      vi.stubEnv('META_BUSINESS_ID', 'biz');
      sincronizar.mockReset().mockResolvedValue({ success: true });
    });

    it('entrega a cada producto los artículos de todas las páginas', async () => {
      publicar('A', 'B', 'C', 'D', 'E');

      await lote().sincronizarLoteConMetaCatalog([7], 1);

      expect([...sincronizar.mock.calls[0][2].existingByRetailer.keys()]).toEqual(['A', 'B', 'C', 'D', 'E']);
    });

    it('registra el error en todos los productos si no puede leer el catálogo', async () => {
      meta.rechazar('products', 'Token vencido');

      await expect(lote().sincronizarLoteConMetaCatalog([7, 8], 1)).resolves.toEqual({
        exitosos: 0,
        fallidos: 2,
        total: 2,
      });
      expect(sincronizar).not.toHaveBeenCalled();
      expect(consultas("meta_sync_status = 'error'")[0][1]).toEqual(['Token vencido', [7, 8], 1]);
    });
  });
});
