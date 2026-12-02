import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Tipo con el que se guardan las notas en `public.mensaje` (la columna direccion solo admite inbound/outbound). */
export const TIPO_NOTA_INTERNA = 'nota_interna';
const MAX_NOTA = 1000;

/**
 * RF-22: notas internas del CRM. Se guardan en `mensaje` como `outbound` con tipo `nota_interna`
 * y metadata.interna = true. Este repositorio NO llama a Meta: la nota jamás sale por WhatsApp.
 */
@Injectable()
export class ChatNotaRepository {
  constructor(private readonly dataSource: DataSource) {}

  async crear(empresaId: number, conversacionId: number, texto: unknown, usuarioId?: number) {
    const contenido = typeof texto === 'string' ? texto.trim() : '';
    if (!contenido) throw new BadRequestException('La nota no puede estar vacía');
    if (contenido.length > MAX_NOTA) {
      throw new BadRequestException(`La nota no puede superar ${MAX_NOTA} caracteres`);
    }

    const conversacion = (
      await this.dataSource.query(
        `SELECT id_conversacion, tercero_id FROM public.conversacion WHERE id_conversacion = $1 AND empresa_id = $2;`,
        [conversacionId, empresaId],
      )
    )[0];
    if (!conversacion) throw new NotFoundException('Conversación no encontrada');

    const autor = await this.autorDe(empresaId, usuarioId);
    const filas = await this.dataSource.query(
      `INSERT INTO public.mensaje
         (empresa_id, conversacion_id, tercero_id, external_message_id, direccion, tipo, contenido, metadata, created_at)
       VALUES ($1, $2, $3, $4, 'outbound', $5, $6, $7, NOW())
       RETURNING id_mensaje, created_at;`,
      [
        empresaId,
        conversacionId,
        conversacion.tercero_id ?? null,
        `nota-${randomUUID()}`,
        TIPO_NOTA_INTERNA,
        contenido,
        JSON.stringify({ interna: true, autor }),
      ],
    );

    return {
      id: Number(filas[0].id_mensaje),
      emisor: 'nota',
      tipo: TIPO_NOTA_INTERNA,
      texto: contenido,
      autor: autor.nombre,
      hora: new Date(filas[0].created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
  }

  /** Nombre del asesor que escribe la nota (de la empresa del token). */
  private async autorDe(empresaId: number, usuarioId?: number) {
    if (!usuarioId) return { id: null, nombre: 'Asesor' };
    const u = (
      await this.dataSource.query(
        `SELECT nombre, apellido FROM public.usuario WHERE id_usuario = $1 AND empresa_id = $2;`,
        [usuarioId, empresaId],
      )
    )[0];
    const nombre = [u?.nombre, u?.apellido].filter(Boolean).join(' ').trim();
    return { id: usuarioId, nombre: nombre || 'Asesor' };
  }
}
