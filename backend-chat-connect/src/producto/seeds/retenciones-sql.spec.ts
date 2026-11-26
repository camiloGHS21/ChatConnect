import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const semilla = await readFile(new URL('./retenciones-dian.sql', import.meta.url), 'utf8');
const esquema = await readFile(new URL('./retenciones-schema.sql', import.meta.url), 'utf8');
// Lee el catálogo de producción: los datos de prueba no sustituyen el SQL persistido.
const patron = /\('([A-Z0-9_]+)', '((?:[^']|'')*)', '(RENTA|IVA|ICA|OTRO)', (NULL|[\d.]+)(?:::numeric)?, '(PAGO|IVA|AIU|ESPECIAL)', (NULL|[\d.]+)(?:::numeric)?,\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*'([^']+)', (TRUE|FALSE)\)/g;
const datos = Array.from(semilla.matchAll(patron), m => ({
  codigo: m[1], nombre: m[2], grupo: m[3],
  porcentaje: m[4] === 'NULL' ? null : Number(m[4]), base: m[5],
  minimo: m[6] === 'NULL' ? null : Number(m[6]), condicion: m[7],
  norma: m[8], documento: m[9], seleccionable: m[10] === 'TRUE',
}));
const concepto = (codigo: string) => {
  const dato = datos.find(d => d.codigo === codigo);
  expect(dato, codigo).toBeDefined();
  return dato!;
};

describe('SQL retenciones: integridad del catálogo parcial y persistencia', () => {
  it('es un INSERT parametrizado sin UPSERT destructivo, UPDATE ni eliminación', () => {
    expect(semilla).toContain('SELECT $1::bigint');
    expect(semilla).toContain('INSERT INTO public.retencion');
    expect(semilla).toContain('ON CONFLICT DO NOTHING');
    expect(semilla).not.toMatch(/DO UPDATE|\bUPDATE public\.|\bDELETE FROM|\bTRUNCATE\b/);
    expect(semilla).toContain("DATE '2026-11-10'");
    expect(semilla).toContain('d.norma, c.url || d.documento');
    expect(semilla).toContain('d.condicion || c.alcance');
  });

  it('cada tupla tiene identidad única, nombre <=150, condición, norma y fuente oficial', () => {
    expect(datos.length).toBeGreaterThanOrEqual(30);
    expect(datos).toHaveLength(Array.from(semilla.matchAll(/\('(?:RF_|RIVA_|REF_)/g)).length);
    expect(new Set(datos.map(d => d.codigo)).size).toBe(datos.length);
    expect(new Set(datos.map(d => d.nombre)).size).toBe(datos.length);
    expect(semilla).toContain('https://normograma.dian.gov.co/dian/compilacion/docs/');
    for (const d of datos) {
      expect(d.nombre.length).toBeLessThanOrEqual(150);
      expect(d.codigo.length).toBeLessThanOrEqual(80);
      expect(d.condicion.length).toBeGreaterThan(40);
      expect(d.norma.length).toBeGreaterThan(10);
      expect(d.documento).toMatch(/^[a-z0-9_().#-]+\.htm(?:#.*)?$/);
      if (d.seleccionable) expect(d.porcentaje).not.toBeNull();
    }
  });

  it('mantiene como referencias sin tasa plana nómina, exterior, CIIU y reteICA', () => {
    for (const codigo of ['REF_RENTA_TRABAJO', 'REF_PAGOS_EXTERIOR', 'REF_AUTORRETENCION_CIIU', 'REF_RETEICA_MUNICIPAL']) {
      expect(concepto(codigo)).toMatchObject({ seleccionable: false, porcentaje: null, base: 'ESPECIAL', minimo: null });
    }
    expect(concepto('REF_RETEICA_MUNICIPAL').grupo).toBe('ICA');
    expect(concepto('REF_VIGENCIA_572').condicion).toContain('ejecutoria');
    for (const d of datos.filter(d => !d.seleccionable)) expect(d.porcentaje).toBeNull();
  });

  it('distingue umbrales restablecidos y límites estrictos de agro y café', () => {
    expect(concepto('RF_COMPRAS_DECLARANTE')).toMatchObject({ porcentaje: 2.5, minimo: 10 });
    expect(concepto('RF_SERVICIOS_DECLARANTE')).toMatchObject({ porcentaje: 4, minimo: 2 });
    for (const codigo of ['RF_AGRO_SIN_PROCESAMIENTO', 'RF_CAFE_PERGAMINO_CEREZA']) {
      expect(concepto(codigo).minimo).toBe(70);
      expect(concepto(codigo).condicion).toContain('EXCEDE 70 UVT (>)');
    }
    expect(concepto('RF_HONORARIOS_PN_3300').minimo).toBe(0);
    expect(concepto('RF_HONORARIOS_PN_3300').norma).toContain('no es la base mínima');
  });

  it('incorpora ampliaciones verificadas sin convertir transporte especial en tarifa universal', () => {
    expect(concepto('RF_CARGA_TERRESTRE')).toMatchObject({ porcentaje: 1, minimo: 2 });
    expect(concepto('RF_TRANSPORTE_PASAJEROS')).toMatchObject({ porcentaje: 3.5, minimo: 10 });
    expect(concepto('RF_ARRENDAMIENTO_INMUEBLES')).toMatchObject({ porcentaje: 3.5, minimo: 10 });
    expect(concepto('RF_ARRENDAMIENTO_MUEBLES')).toMatchObject({ porcentaje: 4, minimo: 0 });
    expect(concepto('RF_CONSTRUCCION_URBANIZACION')).toMatchObject({ porcentaje: 2, minimo: 10 });
    expect(concepto('RF_COMBUSTIBLES_PETROLEO').porcentaje).toBe(0.1);
    expect(concepto('RF_ORO_CI').porcentaje).toBe(2.5);
    expect(concepto('REF_TRANSPORTE_AEREO_MARITIMO')).toMatchObject({ porcentaje: null, seleccionable: false });
  });

  it('reteIVA 15/10/100 siempre se liquida sobre IVA, con condiciones y mínimos por supuesto', () => {
    const iva = datos.filter(d => d.grupo === 'IVA');
    expect(iva).toHaveLength(6);
    expect(new Set(iva.map(d => d.porcentaje))).toEqual(new Set([15, 10, 100]));
    for (const d of iva) {
      expect(d.base).toBe('IVA');
      expect(d.condicion).toMatch(/NO (?:\d+% del |del |al |el )?precio/);
    }
    expect(concepto('RIVA_REDUCIDA_BIENES').condicion).toContain('EJECUTORIADA');
    expect(concepto('RIVA_DIGITALES_NUM8').condicion).toContain('voluntariamente');
    expect(concepto('RIVA_EXTERIOR_NUM3').minimo).toBe(0);
    expect(concepto('RIVA_GENERAL_BIENES').minimo).toBe(10);
    expect(concepto('RIVA_GENERAL_SERVICIOS').minimo).toBe(2);
  });

  it('AIU conserva umbral de operación y doctrina reconsiderada, no total del pago', () => {
    for (const codigo of ['RF_TEMPORALES_AIU', 'RF_ASEO_VIGILANCIA_AIU']) {
      const d = concepto(codigo);
      expect(d).toMatchObject({ base: 'AIU', minimo: 2, documento: 'oficio_dian_16207_2026.htm' });
      expect(d.condicion).toContain('10% del contrato');
    }
  });
});

describe('SQL esquema: migración aditiva y protección de legacy', () => {
  it('añade columnas idempotentes sin inferir tarifas de nombres ni borrar datos', () => {
    for (const columna of [
      'codigo', 'grupo', 'tipo', 'porcentaje', 'base_calculo', 'base_minima_uvt',
      'condicion', 'norma', 'fuente_url', 'seleccionable', 'verificado_en',
    ]) expect(esquema).toContain(`ADD COLUMN IF NOT EXISTS ${columna} `);
    expect(esquema).not.toMatch(/\bUPDATE public\.|\bDELETE FROM|\bDROP\b/);
    expect(esquema).toContain("grupo VARCHAR(10) NOT NULL DEFAULT 'OTRO'");
    expect(esquema).toContain("base_calculo VARCHAR(10) NOT NULL DEFAULT 'ESPECIAL'");
    expect(esquema).toContain('porcentaje NUMERIC(9,4),');
    expect(esquema).not.toMatch(/porcentaje NUMERIC[^,]*DEFAULT/);
    expect(esquema).toContain("tipo VARCHAR(30) NOT NULL DEFAULT 'PORCENTAJE'");
    expect(esquema).toContain('seleccionable BOOLEAN NOT NULL DEFAULT TRUE');
  });

  it('deduplica código por empresa permitiendo NULL legacy sin eliminar la unicidad por nombre', () => {
    expect(esquema).toContain('CREATE UNIQUE INDEX IF NOT EXISTS retencion_empresa_codigo_unique');
    expect(esquema).toContain('(empresa_id, codigo) WHERE codigo IS NOT NULL');
    expect(esquema).not.toContain('DROP CONSTRAINT');
  });
});
