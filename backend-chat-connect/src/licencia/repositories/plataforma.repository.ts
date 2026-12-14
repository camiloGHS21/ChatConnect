import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { LicenciaRepository } from './licencia.repository.js';

const CORREO = /^[^\s@]{1,64}@[^\s@]{1,120}\.[^\s@]{2,}$/;
const ROLES = ['administrador', 'asesor'];
const CAMPOS_EMPRESA = [
  'nombre_comercial', 'razon_social', 'nit', 'telefono', 'whatsapp', 'email',
  'direccion', 'pais', 'departamento', 'ciudad', 'sector',
] as const;
const CAMPOS_USUARIO = ['nombre', 'apellido', 'email', 'password'] as const;

function entero(valor: unknown, nombre: string, maximo: number): number {
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 1 || n > maximo) throw new BadRequestException({ error: `${nombre} no es válido.` });
  return n;
}

/** Todos los campos son obligatorios. */
function textos<K extends string>(origen: any, campos: readonly K[], grupo: string): Record<K, string> {
  const salida = {} as Record<K, string>;
  const faltan: string[] = [];
  for (const campo of campos) {
    const valor = typeof origen?.[campo] === 'string' ? origen[campo].trim() : '';
    if (!valor) faltan.push(`${grupo}.${campo}`);
    salida[campo] = valor;
  }
  if (faltan.length) throw new BadRequestException({ error: `Faltan datos: ${faltan.join(', ')}` });
  return salida;
}

/** Administración de empresas desde el panel de licencias. */
@Injectable()
export class PlataformaRepository {
  constructor(
    private readonly dataSource: DataSource,
    private readonly licencias: LicenciaRepository,
  ) {}

  async listar() {
    await this.licencias.asegurarTabla();
    return this.dataSource.query(
      `SELECT e.id_empresa::int AS id, e.nombre_comercial, e.nit, e.whatsapp, e.estado, l.vence_en,
              (SELECT u.email FROM public.usuario u WHERE u.empresa_id = e.id_empresa ORDER BY u.id_usuario LIMIT 1) AS email,
              (SELECT COUNT(*)::int FROM public.usuario u WHERE u.empresa_id = e.id_empresa) AS usuarios
         FROM public.empresa e
         LEFT JOIN public.licencia_empresa l ON l.empresa_id = e.id_empresa
        ORDER BY e.id_empresa DESC`,
    );
  }

  /** Empresa y su primer usuario, en una sola transacción; con `dias`, además su plazo de licencia. */
  async crear(datos: any) {
    const empresa = textos(datos?.empresa, CAMPOS_EMPRESA, 'empresa');
    const usuario = textos(datos?.usuario, CAMPOS_USUARIO, 'usuario');
    const email = usuario.email.toLowerCase();
    const rol = datos.usuario.rol ?? 'administrador';
    if (!CORREO.test(email)) throw new BadRequestException({ error: 'El correo del usuario no es válido.' });
    if (!ROLES.includes(rol)) throw new BadRequestException({ error: 'El rol debe ser administrador o asesor.' });
    if (usuario.password.length < 8) throw new BadRequestException({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    const dias = datos.dias == null ? null : entero(datos.dias, 'Los días de licencia', 36500);
    const hash = await bcrypt.hash(usuario.password, 10);
    await this.licencias.asegurarTabla();

    return this.dataSource.transaction(async (em) => {
      const [repetido] = await em.query('SELECT 1 FROM public.usuario WHERE lower(email) = $1 LIMIT 1', [email]);
      if (repetido) throw new ConflictException({ error: 'Ya existe un usuario con ese correo.' });

      const [{ id }] = await em.query(`SELECT nextval(pg_get_serial_sequence('public.empresa', 'id_empresa')) AS id`);
      // La seguridad por filas exige fijar la empresa antes de insertar.
      await em.query(`SELECT set_config('app.current_empresa_id', $1, true)`, [String(id)]);
      await em.query(
        `INSERT INTO public.empresa (id_empresa, ${CAMPOS_EMPRESA.join(', ')}, categoria_producto_obligatoria, estado)
         VALUES ($1, ${CAMPOS_EMPRESA.map((_, i) => `$${i + 2}`).join(', ')}, TRUE, 'activo')`,
        [id, ...CAMPOS_EMPRESA.map((campo) => empresa[campo])],
      );
      const [creado] = await em.query(
        `INSERT INTO public.usuario (empresa_id, nombre, apellido, email, password_hash, rol, estado)
         VALUES ($1, $2, $3, $4, $5, $6, 'activo') RETURNING id_usuario::int AS id`,
        [id, usuario.nombre, usuario.apellido, email, hash, rol],
      );
      const venceEn = dias ? await this.licencias.sumar(Number(id), { dias }, null, em) : null;
      return { id: Number(id), usuarioId: creado.id, email, venceEn };
    });
  }

  async renovar(empresaId: unknown, meses: unknown) {
    const id = await this.existente(empresaId);
    return { id, venceEn: await this.licencias.sumar(id, { meses: entero(meses, 'La cantidad de meses', 1200) }) };
  }

  async bloquear(empresaId: unknown) {
    const id = await this.existente(empresaId);
    await this.licencias.bloquear(id);
    return { id, bloqueada: true };
  }

  private async existente(empresaId: unknown): Promise<number> {
    const id = entero(empresaId, 'La empresa', Number.MAX_SAFE_INTEGER);
    const [fila] = await this.dataSource.query('SELECT 1 FROM public.empresa WHERE id_empresa = $1', [id]);
    if (!fila) throw new NotFoundException({ error: 'La empresa no existe.' });
    await this.licencias.asegurarTabla();
    return id;
  }
}
