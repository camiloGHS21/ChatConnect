import { BadRequestException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { RetencionItemDto } from '../dto/create-producto.dto.js';
import { resolverRetencionProducto } from './producto-retencion.helper.js';

const oficial = {
  id_retencion: '21', empresa_id: '7', codigo: 'RIVA_GENERAL_BIENES',
  estado: 'activo', seleccionable: true, porcentaje: '15.0000', base_calculo: 'IVA',
};
const dto: RetencionItemDto = { retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 2.5 };

function escenario(fila: Record<string, unknown> | null = oficial) {
  const query = vi.fn().mockResolvedValue(fila ? [fila] : []);
  const runner = { query } as unknown as Pick<QueryRunner, 'query'>;
  return {
    query,
    resolver: (entrada: object = dto, existente = false) =>
      resolverRetencionProducto(runner, entrada as unknown as RetencionItemDto, 7, existente),
  };
}

describe('resolverRetencionProducto: identidad y compatibilidad de esquema', () => {
  it('consulta todos los campos por ID y empresa sin exigir columnas nuevas en SQL', async () => {
    const e = escenario({ id_retencion: 21 });
    await expect(e.resolver({ ...dto, retencion_id: '21' })).resolves.toEqual({
      retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 2.5, valor_fijo: null,
    });
    expect(e.query).toHaveBeenCalledWith(
      'SELECT * FROM public.retencion WHERE id_retencion = $1 AND empresa_id = $2;', [21, 7],
    );
  });

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 'abc', null, undefined])(
    'rechaza ID inválido %s antes de consultar', async id => {
      const e = escenario();
      await expect(e.resolver({ ...dto, retencion_id: id })).rejects.toThrow(BadRequestException);
      expect(e.query).not.toHaveBeenCalled();
    },
  );

  it('rechaza un ID inexistente o ajeno sin hacer otra consulta sin empresa', async () => {
    const e = escenario(null);
    await expect(e.resolver()).rejects.toThrow('La retención no existe en la empresa');
    expect(e.query).toHaveBeenCalledExactlyOnceWith(expect.any(String), [21, 7]);
  });

  it('propaga fallos del queryRunner', async () => {
    const e = escenario();
    const error = new Error('sin conexión');
    e.query.mockRejectedValue(error);
    await expect(e.resolver()).rejects.toBe(error);
  });
});

describe('resolverRetencionProducto: tarifa oficial', () => {
  it.each([
    { ...dto, porcentaje: 99, valor_fijo: 123 },
    { ...dto, tipo: 'VALOR_FIJO', porcentaje: null, valor_fijo: 123 },
    { retencion_id: 21 },
    { retencion_id: 21, tipo: 'REFERENCIA', porcentaje: Infinity, valor_fijo: -1 },
  ])('ignora tipo y valores enviados por el cliente: %j', async entrada => {
    await expect(escenario().resolver(entrada)).resolves.toEqual({
      retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 15, valor_fijo: null,
    });
  });

  it.each([0, '0.0000', 2.5, '0.1000', 100])('normaliza la tasa del catálogo %s', async porcentaje => {
    await expect(escenario({ ...oficial, porcentaje }).resolver()).resolves.toMatchObject({
      tipo: 'PORCENTAJE', porcentaje: Number(porcentaje), valor_fijo: null,
    });
  });

  it.each([null, undefined, '', ' ', NaN, Infinity, -1, 100.01, 'abc', true])(
    'rechaza tarifa oficial inválida %s sin sustituirla por la del cliente', async porcentaje => {
      await expect(escenario({ ...oficial, porcentaje }).resolver()).rejects.toThrow(BadRequestException);
    },
  );

  it.each([false, null, undefined])('exige seleccionable === true, recibido %s', async seleccionable => {
    await expect(escenario({ ...oficial, seleccionable }).resolver())
      .rejects.toThrow('La retención no es seleccionable para productos');
  });

  it.each([false, true])('rechaza referencia enviada como 0%%, existente=%s', async existente => {
    const e = escenario({
      ...oficial, codigo: 'REF_RETEICA_MUNICIPAL', tipo: 'REFERENCIA',
      seleccionable: false, porcentaje: null, base_calculo: 'ESPECIAL',
    });
    await expect(e.resolver({ ...dto, porcentaje: 0 }, existente))
      .rejects.toThrow('La retención no es seleccionable para productos');
  });
});

describe('resolverRetencionProducto: estado del catálogo', () => {
  it.each([oficial, { id_retencion: 21, codigo: null }])('rechaza nuevas inactivas: %j', async fila => {
    await expect(escenario({ ...fila, estado: 'inactivo' }).resolver())
      .rejects.toThrow('No se puede asignar una retención inactiva');
  });

  it('conserva oficial inactiva existente usando la tarifa del catálogo', async () => {
    await expect(escenario({ ...oficial, estado: 'inactivo' }).resolver(dto, true)).resolves.toEqual({
      retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 15, valor_fijo: null,
    });
  });

  it('conserva legacy inactiva existente con edición manual válida', async () => {
    const e = escenario({ id_retencion: 21, codigo: null, estado: 'inactivo' });
    await expect(e.resolver({ ...dto, tipo: 'VALOR_FIJO', valor_fijo: 1250.75 }, true)).resolves.toEqual({
      retencion_id: 21, tipo: 'VALOR_FIJO', porcentaje: null, valor_fijo: 1250.75,
    });
  });

  it('ser existente no habilita una tarifa oficial inválida', async () => {
    await expect(escenario({ ...oficial, estado: 'inactivo', porcentaje: -1 }).resolver(dto, true))
      .rejects.toThrow(BadRequestException);
  });
});

describe('resolverRetencionProducto: edición legacy', () => {
  const legacy = { id_retencion: 21, codigo: null, estado: 'activo', porcentaje: null, base_calculo: 'ESPECIAL' };

  it.each([0, '2.5000', 100])('acepta porcentaje manual %s e ignora el valor fijo', async porcentaje => {
    await expect(escenario(legacy).resolver({ ...dto, porcentaje, valor_fijo: 999 })).resolves.toEqual({
      retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: Number(porcentaje), valor_fijo: null,
    });
  });

  it.each([0, '1350.75', 101])('acepta valor fijo manual %s sin límite de porcentaje', async valor_fijo => {
    await expect(escenario(legacy).resolver({ ...dto, tipo: 'VALOR_FIJO', valor_fijo })).resolves.toEqual({
      retencion_id: 21, tipo: 'VALOR_FIJO', porcentaje: null, valor_fijo: Number(valor_fijo),
    });
  });

  it.each([null, undefined, '', ' ', NaN, Infinity, -Infinity, -1, 100.01, 'abc', true, []])(
    'rechaza porcentaje manual inválido %s', async porcentaje => {
      await expect(escenario(legacy).resolver({ ...dto, porcentaje })).rejects.toThrow(BadRequestException);
    },
  );

  it.each([null, undefined, '', ' ', NaN, Infinity, -Infinity, -1, 'abc', true, []])(
    'rechaza valor fijo manual inválido %s', async valor_fijo => {
      await expect(escenario(legacy).resolver({ ...dto, tipo: 'VALOR_FIJO', valor_fijo }))
        .rejects.toThrow(BadRequestException);
    },
  );

  it.each(['REFERENCIA', 'VALOR', '', 1])('rechaza tipo manual inválido %s', async tipo => {
    await expect(escenario(legacy).resolver({ ...dto, tipo })).rejects.toThrow('El tipo de retención debe ser');
  });

  it('mantiene el tipo porcentual por defecto y no infiere tarifas del nombre', async () => {
    const e = escenario({ ...legacy, nombre: 'Retefuente 99%', porcentaje: 99 });
    await expect(e.resolver({ retencion_id: 21, porcentaje: 3.75 })).resolves.toEqual({
      retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 3.75, valor_fijo: null,
    });
  });
});
