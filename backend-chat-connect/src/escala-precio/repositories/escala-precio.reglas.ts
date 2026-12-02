import { BadRequestException } from '@nestjs/common';
import type { EscalaPrecioDto } from '../dto/escala-precio.dto.js';

export const MAX_ESCALAS = 50;
const PRECIO_MAXIMO = 999_999_999_999.99;

export interface EscalaValida {
  lista_precio_id: number;
  cantidad_minima: number;
  cantidad_maxima: number | null;
  precio: number;
  moneda: string;
  fecha_inicio: Date | null;
  fecha_fin: Date | null;
  activo: boolean;
}

const entero = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) ? n : null;
};

const fecha = (v: unknown, etiqueta: string): Date | null => {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${etiqueta} no es una fecha válida`);
  return d;
};

/** Valida y normaliza las escalas de UN producto. Lanza 400 con el número de fila que falla. */
export function validarEscalas(entrada: unknown): EscalaValida[] {
  if (!Array.isArray(entrada)) throw new BadRequestException('escalas debe ser una lista');
  if (entrada.length > MAX_ESCALAS) throw new BadRequestException(`No se permiten más de ${MAX_ESCALAS} escalas por producto`);

  const escalas = entrada.map((fila: Partial<EscalaPrecioDto>, i) => {
    const f = `Escala ${i + 1}`;
    const lista = entero(fila?.lista_precio_id);
    if (!lista || lista <= 0) throw new BadRequestException(`${f}: elige una lista de precios`);
    const minima = entero(fila?.cantidad_minima);
    if (!minima || minima < 1) throw new BadRequestException(`${f}: la cantidad mínima debe ser un entero mayor o igual a 1`);
    const maxima = fila?.cantidad_maxima === undefined || fila.cantidad_maxima === null || (fila.cantidad_maxima as unknown) === ''
      ? null
      : entero(fila.cantidad_maxima);
    if (maxima !== null && (maxima < minima)) {
      throw new BadRequestException(`${f}: la cantidad máxima debe ser un entero mayor o igual a la mínima (o quedar vacía)`);
    }
    const precioNum = typeof fila?.precio === 'string' ? Number(fila.precio) : fila?.precio;
    if (typeof precioNum !== 'number' || !Number.isFinite(precioNum) || precioNum < 0 || precioNum > PRECIO_MAXIMO) {
      throw new BadRequestException(`${f}: el precio debe ser un número mayor o igual a 0`);
    }
    const moneda = String(fila?.moneda ?? 'COP').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(moneda)) throw new BadRequestException(`${f}: la moneda debe ser un código de 3 letras (ej. COP)`);
    const inicio = fecha(fila?.fecha_inicio, `${f}: la fecha de inicio`);
    const fin = fecha(fila?.fecha_fin, `${f}: la fecha de fin`);
    if (inicio && fin && fin < inicio) throw new BadRequestException(`${f}: la vigencia termina antes de empezar`);
    return {
      lista_precio_id: lista,
      cantidad_minima: minima,
      cantidad_maxima: maxima,
      precio: Math.round(precioNum * 100) / 100,
      moneda,
      fecha_inicio: inicio,
      fecha_fin: fin,
      activo: fila?.activo === undefined ? true : Boolean(fila.activo),
    } satisfies EscalaValida;
  });

  validarSinCruces(escalas);
  return escalas;
}

/** Dos escalas activas de la misma lista no pueden cubrir las mismas cantidades en las mismas fechas. */
function validarSinCruces(escalas: EscalaValida[]): void {
  const infinito = Number.POSITIVE_INFINITY;
  for (let a = 0; a < escalas.length; a++) {
    for (let b = a + 1; b < escalas.length; b++) {
      const x = escalas[a];
      const y = escalas[b];
      if (!x.activo || !y.activo || x.lista_precio_id !== y.lista_precio_id) continue;
      const cruzaCantidad = x.cantidad_minima <= (y.cantidad_maxima ?? infinito) && y.cantidad_minima <= (x.cantidad_maxima ?? infinito);
      const xi = x.fecha_inicio?.getTime() ?? -infinito;
      const xf = x.fecha_fin?.getTime() ?? infinito;
      const yi = y.fecha_inicio?.getTime() ?? -infinito;
      const yf = y.fecha_fin?.getTime() ?? infinito;
      if (cruzaCantidad && xi <= yf && yi <= xf) {
        throw new BadRequestException(`Las escalas ${a + 1} y ${b + 1} se cruzan: cubren las mismas cantidades en la misma lista y fechas`);
      }
    }
  }
}
