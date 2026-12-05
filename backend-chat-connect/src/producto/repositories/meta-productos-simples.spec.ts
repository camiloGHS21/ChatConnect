import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaSyncRepository } from './meta-sync.repository.js';
import { MetaCatalogRepository } from './meta-catalog.repository.js';
import { ProductoUpdateRepository } from './producto-update.repository.js';
import type { ProductoQueryRepository } from './producto-query.repository.js';
import { crearMetaSimulado } from '../../../test/test-utils/meta-simulado.js';

const producto = { id_producto: 7, codigo_interno: 'COD-7', nombre: 'Taladro', precio_base: 80000, precio_impuesto: 95000, disponible: 6 };

const variante = (id: number, sku: string) => ({
  id_producto: 7,
  codigo_interno: 'COD-7',
  referencia_principal: 'REF-A',
  id_producto_variante: id,
  sku,
  referencia: null,
  precio: 100000,
  estado: 'activo',
  componentes: [],
  disponible: 2,
});

interface Estado {
  referencia: string;
  variantes: ReturnType<typeof variante>[];
}

describe('Artículos viejos de productos simples en Meta', () => {
  const query = vi.fn();
  let actual: Estado;
  let despues: Estado;
  let fbProductId: string | null;
  let deOtroProducto: string[];
  let meta: ReturnType<typeof crearMetaSimulado>;
  let repo: ProductoUpdateRepository;

  const publicar = (...ids: string[]) => meta.articulos.push(...ids.map((id) => ({ id: `FB-${id}`, retailer_id: id })));
  const consultas = (fragmento: string) => query.mock.calls.filter(([sql]) => String(sql).includes(fragmento));
  const errorGuardado = () => consultas("meta_sync_status = 'error'").at(-1)?.[1]?.[0] as string | undefined;
  const editar = () => repo.actualizarProducto(7, { nombre: 'Taladro' } as any, 1);
  const agotado = { availability: 'out of stock' };
  const vigente = { name: 'Taladro', price: 9500000, currency: 'COP', availability: 'in stock' };

  beforeEach(() => {
    vi.stubEnv('META_PERMANENT_TOKEN', 'token-ficticio');
    vi.stubEnv('META_API_VERSION', 'v21.0');
    meta = crearMetaSimulado();
    vi.stubGlobal('fetch', meta.fetch);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    actual = { referencia: 'REF-A', variantes: [] };
    despues = actual;
    fbProductId = null;
    deOtroProducto = [];
    // Como PostgreSQL: cada columna nueva solo llega si la consulta la pide.
    query.mockReset().mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.canal')) return [{ catalog_id: 'CAT' }];
      if (sql.includes('unnest')) return deOtroProducto.map((ref) => ({ ref }));
      if (sql.includes('FROM public.producto_variante v')) return actual.variantes;
      if (sql.includes('imagen_url')) {
        return [{ ...producto, ...(sql.includes('AS referencia_anterior') ? { referencia_anterior: actual.referencia } : {}) }];
      }
      if (sql.includes('AS referencia_principal')) {
        const columnaFb = sql.includes('p.fb_product_id') ? { fb_product_id: fbProductId } : {};
        return [{ ...producto, referencia_principal: actual.referencia, ...columnaFb }];
      }
      return [];
    });
    const dataSource = {
      query,
      createQueryRunner: () => ({
        connect: vi.fn(),
        startTransaction: vi.fn(),
        // Al confirmar el guardado, la base pasa a tener el estado nuevo.
        commitTransaction: vi.fn(async () => {
          actual = despues;
        }),
        rollbackTransaction: vi.fn(),
        release: vi.fn(),
        query: vi.fn().mockResolvedValue([]),
      }),
    } as unknown as DataSource;
    repo = new ProductoUpdateRepository(dataSource, new MetaCatalogRepository(dataSource, new MetaSyncRepository(dataSource)), {
      getProductoPorId: vi.fn(),
    } as unknown as ProductoQueryRepository);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('producto simple que pasa a tener variantes', () => {
    beforeEach(() => {
      despues = { referencia: 'REF-A', variantes: [variante(1, 'TAL-110')] };
      publicar('REF-A', 'TAL-110');
    });

    it('marca agotado el artículo simple y actualiza las variantes', async () => {
      await editar();

      expect(meta.envios()['FB-REF-A']).toEqual(agotado);
      expect(meta.envios()['FB-TAL-110'].availability).toBe('in stock');
    });

    it('no marca agotada una variante que usa la referencia principal como SKU', async () => {
      despues = { referencia: 'REF-A', variantes: [variante(1, 'REF-A')] };

      await editar();

      expect(meta.envios()['FB-REF-A'].availability).toBe('in stock');
    });

    it('no toca el artículo si esa referencia la usa otro producto', async () => {
      deOtroProducto = ['REF-A'];

      await editar();

      expect(meta.envios()).not.toHaveProperty('FB-REF-A');
    });

    it('registra el rechazo del artículo simple como un error que otra edición puede borrar', async () => {
      meta.rechazar('FB-REF-A', 'No disponible');
      await editar();

      expect(errorGuardado()).toBe('Actualización en Meta: REF-A: No disponible');
    });
  });

  describe('producto simple que cambia de referencia', () => {
    beforeEach(() => {
      despues = { referencia: 'REF-B', variantes: [] };
    });

    it('marca agotado el artículo anterior si la referencia nueva ya está publicada', async () => {
      publicar('REF-A', 'REF-B');
      fbProductId = 'FB-REF-A';

      await editar();

      expect(meta.envios()['FB-REF-A']).toEqual(agotado);
      expect(meta.envios()['FB-REF-B']).toEqual(vigente);
    });

    it('renombra el artículo que la publicación completa va a reutilizar, y lo sigue actualizando', async () => {
      publicar('REF-A');
      fbProductId = 'FB-REF-A';

      await editar();
      expect(meta.envios()['FB-REF-A']).toEqual({ ...vigente, retailer_id: 'REF-B' });

      await editar();
      expect(meta.envios()['FB-REF-A']).toEqual(vigente);
    });

    it('marca agotado el artículo anterior si la publicación completa no lo va a reutilizar', async () => {
      publicar('REF-A');
      fbProductId = 'OTRO';

      await editar();

      expect(meta.envios()['FB-REF-A']).toEqual(agotado);
    });

    it('no toca la referencia anterior si la usa otro producto', async () => {
      publicar('REF-A');
      fbProductId = 'FB-REF-A';
      deOtroProducto = ['REF-A'];

      await editar();

      expect(meta.envios()).toEqual({});
    });

    it('conserva el aviso si Meta no acepta cambiar la referencia', async () => {
      publicar('REF-A');
      fbProductId = 'FB-REF-A';
      meta.rechazar('FB-REF-A', 'retailer_id no editable');

      await editar();

      expect(errorGuardado()).toBe('Meta no aceptó cambiar la referencia REF-A por REF-B. REF-A: retailer_id no editable');
    });
  });
});
