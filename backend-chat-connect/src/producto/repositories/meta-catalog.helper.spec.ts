import { describe, expect, it } from 'vitest';
import {
  buildMetaDescription,
  buildVariantDimensions,
  extractVariantComponents,
  matchVariantImage,
  sanitizeMetaText,
} from './meta-catalog.helper.js';

describe('sanitizeMetaText', () => {
  it('retorna cadena vacía para entradas nulas o vacías', () => {
    expect(sanitizeMetaText('')).toBe('');
    expect(sanitizeMetaText(undefined as unknown as string)).toBe('');
    expect(sanitizeMetaText(null as unknown as string)).toBe('');
  });

  it('elimina URLs, dominios www, enlaces wa.me y correos', () => {
    const limpio = sanitizeMetaText(
      'Producto https://example.com/foo con www.foo.com wa.me/123 y correo a@b.com',
    );
    expect(limpio).toBe('Producto con y correo');
  });

  it('reemplaza términos sensibles por sinónimos permitidos', () => {
    expect(sanitizeMetaText('Vendo réplica de reloj')).toBe('Vendo Compatible con de reloj');
    expect(sanitizeMetaText('acido muriatico concentrado')).toBe('Limpiador Desincrustante concentrado');
    expect(sanitizeMetaText('veneno para ratas fuerte')).toBe('Cebo de Control fuerte');
    expect(sanitizeMetaText('pesticida y plaguicida')).toBe('Protector de Cultivo y Protector de Cultivo');
    expect(sanitizeMetaText('pólvora negra')).toBe('Material Propulsor negra');
    expect(sanitizeMetaText('fulminante de prueba')).toBe('Dispositivo de Fijación de prueba');
  });

  it('elimina palabras prohibidas relacionadas con drogas', () => {
    expect(sanitizeMetaText('Venta de cigarrillo')).toBe('Venta de');
    expect(sanitizeMetaText('marihuana y cannabis')).toBe('y');
  });

  it('colapsa signos repetidos y espacios sobrantes', () => {
    expect(sanitizeMetaText('Oferta!!! Increible??')).toBe('Oferta! Increible!');
    expect(sanitizeMetaText('  hola   mundo  ')).toBe('hola mundo');
  });

  it('convierte títulos en mayúsculas a formato capitalizado', () => {
    expect(sanitizeMetaText('MARTILLO DE ACERO', true)).toBe('Martillo De Acero');
    expect(sanitizeMetaText('Martillo de acero', true)).toBe('Martillo de acero');
  });

  it('limita los títulos a 100 caracteres y las descripciones a 5000', () => {
    expect(sanitizeMetaText('a'.repeat(150), true)).toHaveLength(100);
    expect(sanitizeMetaText('b'.repeat(6000))).toHaveLength(5000);
  });
});

describe('buildMetaDescription', () => {
  it('usa la descripción corta como base sin agregar detalles', () => {
    expect(buildMetaDescription({ prod: { descripcion_corta: 'Un martillo' } })).toBe('Un martillo');
  });

  it('cae a descripcion_larga o al nombre cuando no hay descripción corta', () => {
    expect(buildMetaDescription({ prod: { descripcion_larga: 'Larga', nombre: 'Nombre' } })).toBe('Larga');
    expect(buildMetaDescription({ prod: { nombre: 'Nombre' } })).toBe('Nombre');
  });

  it('agrega referencia, categoría, subcategoría y marca', () => {
    const desc = buildMetaDescription({
      prod: { descripcion_corta: 'Base', marca_nombre: 'Acme' },
      refPrincipal: 'REF-1',
      catNombre: 'Herramientas',
      subcatNombre: 'Manuales',
    });
    expect(desc).toContain('🔖 Referencia: REF-1');
    expect(desc).toContain('🏷️ Categoría: Herramientas');
    expect(desc).toContain('📁 Subcategoría: Manuales');
    expect(desc).toContain('🏷️ Marca: Acme');
  });

  it('usa un icono según el nombre del atributo', () => {
    const attrsMap = new Map<string, any>();
    attrsMap.set('color', { nombre: 'Color', opciones: new Set(['Rojo', 'Azul']) });
    attrsMap.set('talla', { nombre: 'Talla', opciones: new Set(['M']) });
    attrsMap.set('voltaje', { nombre: 'Voltaje', opciones: new Set(['110V']) });
    attrsMap.set('peso', { nombre: 'Peso', opciones: new Set(['2kg']) });

    const desc = buildMetaDescription({ prod: { descripcion_corta: 'Base' }, attrsMap });

    expect(desc).toContain('🎨 Color: Rojo, Azul');
    expect(desc).toContain('📏 Talla: M');
    expect(desc).toContain('⚡ Voltaje: 110V');
    expect(desc).toContain('⚙️ Peso: 2kg');
  });

  it('ignora atributos sin opciones y agrega la ficha técnica', () => {
    const attrsMap = new Map<string, any>();
    attrsMap.set('vacio', { nombre: 'Vacío', opciones: new Set() });

    const desc = buildMetaDescription({
      prod: { descripcion_corta: 'Base', ficha_tecnica: 'Acero templado' },
      attrsMap,
    });

    expect(desc).not.toContain('Vacío');
    expect(desc).toContain('Ficha Técnica');
    expect(desc).toContain('Acero templado');
  });
});

describe('buildVariantDimensions', () => {
  it('mapea los campos estándar de Meta', () => {
    const attrsMap = new Map<string, any>([
      ['color', { nombre: 'Color', opciones: new Set(['Rojo']) }],
      ['talla', { nombre: 'Talla', opciones: new Set(['M']) }],
      ['material', { nombre: 'Material', opciones: new Set(['Cuero']) }],
      ['estampado', { nombre: 'Estampado', opciones: new Set(['Liso']) }],
    ]);

    expect(buildVariantDimensions(attrsMap, [])).toEqual([
      { label: 'Color', product_field: 'color', options: ['Rojo'] },
      { label: 'Talla', product_field: 'size', options: ['M'] },
      { label: 'Material', product_field: 'material', options: ['Cuero'] },
      { label: 'Estampado', product_field: 'pattern', options: ['Liso'] },
    ]);
  });

  it('usa custom_data para atributos desconocidos y omite los vacíos', () => {
    const attrsMap = new Map<string, any>([
      ['peso', { nombre: 'Peso', opciones: new Set(['2kg']) }],
      ['vacio', { nombre: 'Vacío', opciones: new Set() }],
    ]);

    expect(buildVariantDimensions(attrsMap, [])).toEqual([
      { label: 'Peso', product_field: 'custom_data:Peso', options: ['2kg'] },
    ]);
  });

  it('genera una dimensión por defecto a partir de las variantes', () => {
    const dims = buildVariantDimensions(new Map(), [
      { sku: ' SKU1 ' },
      { referencia: 'REF2' },
      { id_producto_variante: 9 },
    ]);

    expect(dims).toEqual([
      { label: 'Opción', product_field: 'size', options: ['SKU1', 'REF2', 'VAR-9'] },
    ]);
  });
});

describe('extractVariantComponents', () => {
  it('clasifica color, talla, material, estampado y atributos adicionales', () => {
    const res = extractVariantComponents([
      { attr_nombre: 'Color', comp_nombre: 'Rojo' },
      { attr_nombre: 'Talla', comp_nombre: 'M' },
      { attr_nombre: 'Material', comp_nombre: 'Cuero' },
      { attr_nombre: 'Estampado', comp_nombre: 'Liso' },
      { attr_nombre: 'Voltaje', comp_nombre: '110V' },
      { attr_nombre: 'Peso', comp_nombre: '2kg' },
    ]);

    expect(res.color).toBe('Rojo');
    expect(res.size).toBe('M');
    expect(res.material).toBe('Cuero');
    expect(res.pattern).toBe('Liso');
    expect(res.additionalAttrs).toEqual({ Voltaje: '110V', Peso: '2kg' });
    expect(res.specsDetails).toContain('🎨 Color: Rojo');
    expect(res.specsDetails).toContain('⚡ Voltaje: 110V');
    expect(res.specsDetails).toContain('⚙️ Peso: 2kg');
  });

  it('retorna campos indefinidos y detalles vacíos sin componentes', () => {
    const res = extractVariantComponents([]);

    expect(res.color).toBeUndefined();
    expect(res.size).toBeUndefined();
    expect(res.material).toBeUndefined();
    expect(res.pattern).toBeUndefined();
    expect(res.additionalAttrs).toEqual({});
    expect(res.specsDetails).toEqual([]);
  });
});

describe('matchVariantImage', () => {
  const fallback = 'https://fallback/x.jpg';

  it('retorna el fallback sin color o sin imágenes', () => {
    expect(matchVariantImage(undefined, [{ url: 'A' }], fallback)).toBe(fallback);
    expect(matchVariantImage('Rojo', [], fallback)).toBe(fallback);
  });

  it('retorna la imagen cuyo nombre o url contiene el color', () => {
    expect(
      matchVariantImage('Rojo', [{ nombre: 'img', url: 'https://x/rojo.png' }], fallback),
    ).toBe('https://x/rojo.png');
  });

  it('aplica equivalencias de color (amarillo, negro, blanco, azul)', () => {
    expect(matchVariantImage('Amarillo', [{ nombre: 'yellow', url: 'Y' }], fallback)).toBe('Y');
    expect(matchVariantImage('Negro', [{ nombre: 'black', url: 'N' }], fallback)).toBe('N');
    expect(matchVariantImage('Blanco', [{ nombre: 'white', url: 'B' }], fallback)).toBe('B');
    expect(matchVariantImage('Azul', [{ nombre: 'blue', url: 'Z' }], fallback)).toBe('Z');
  });

  it('retorna el fallback cuando ninguna imagen coincide', () => {
    expect(matchVariantImage('Rojo', [{ nombre: 'azul', url: 'BL' }], fallback)).toBe(fallback);
  });
});
