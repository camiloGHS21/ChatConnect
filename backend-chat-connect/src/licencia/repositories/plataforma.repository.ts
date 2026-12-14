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

/** Largo máximo de cada columna; las demás admiten texto libre. */
const LARGO: Record<string, number> = {
  nombre_comercial: 200, razon_social: 200, nit: 50, telefono: 50, whatsapp: 30, email: 150,
  pais: 100, departamento: 100, ciudad: 100, sector: 100, nombre: 150, apellido: 150, password: 72,
};

/** Textos recortados; los de `obligatorios` no pueden faltar y los demás pueden quedar vacíos. */
function textos<K extends string>(origen: any, campos: readonly K[], grupo: string, obligatorios: readonly K[]): Record<K, string> {
  const salida = {} as Record<K, string>;
  const faltan: string[] = [];
  for (const campo of campos) {
    const valor = typeof origen?.[campo] === 'string' ? origen[campo].trim() : '';
    if (!valor && obligatorios.includes(campo)) faltan.push(`${grupo}.${campo}`);
    if (valor.length > (LARGO[campo] ?? 500)) throw new BadRequestException({ error: `${grupo}.${campo} es demasiado largo.` });
    salida[campo] = valor;
  }
  if (faltan.length) throw new BadRequestException({ error: `Faltan datos: ${faltan.join(', ')}` });
  return salida;
}

function correo(valor: string): string {
  const email = valor.toLowerCase();
  if (!CORREO.test(email)) throw new BadRequestException({ error: 'El correo no es válido.' });
  return email;
}

function rolValido(valor: unknown): string {
  const rol = typeof valor === 'string' && valor ? valor : 'administrador';
  if (!ROLES.includes(rol)) throw new BadRequestException({ error: 'El rol debe ser administrador o asesor.' });
  return rol;
}

function claveValida(password: string): void {
  if (password.length < 8) throw new BadRequestException({ error: 'La contraseña debe tener al menos 8 caracteres.' });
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

  /** Todos los datos de una empresa y sus usuarios. La contraseña nunca sale. */
  async detalle(empresaId: unknown) {
    const id = await this.existente(empresaId);
    return this.dataSource.transaction(async (em) => {
      await em.query(`SELECT set_config('app.current_empresa_id', $1, true)`, [String(id)]);
      const [empresa] = await em.query(
        `SELECT ${CAMPOS_EMPRESA.join(', ')}, estado FROM public.empresa WHERE id_empresa = $1`,
        [id],
      );
      const usuarios = await em.query(
        `SELECT id_usuario::int AS id, nombre, apellido, email, rol, estado, ultimo_login
           FROM public.usuario WHERE empresa_id = $1 ORDER BY id_usuario`,
        [id],
      );
      const [licencia] = await em.query('SELECT vence_en FROM public.licencia_empresa WHERE empresa_id = $1', [id]);
      return { id, empresa, usuarios, vence_en: licencia?.vence_en ?? null };
    });
  }

  /** Cambia los datos de la empresa y, si llega, los de uno de sus usuarios. No elimina nada. */
  async editar(empresaId: unknown, datos: any) {
    const id = await this.existente(empresaId);
    const empresa = textos(datos?.empresa, CAMPOS_EMPRESA, 'empresa', ['nombre_comercial']);
    if (empresa.email) empresa.email = correo(empresa.email);
    const usuario = datos?.usuario ? this.cambiosUsuario(datos.usuario) : null;
    const hash = usuario?.password ? await bcrypt.hash(usuario.password, 10) : null;

    await this.dataSource.transaction(async (em) => {
      if (usuario) {
        // Antes de fijar la empresa, para ver también los correos de las demás.
        const [repetido] = await em.query(
          'SELECT 1 FROM public.usuario WHERE lower(email) = $1 AND id_usuario <> $2 LIMIT 1',
          [usuario.email, usuario.id],
        );
        if (repetido) throw new ConflictException({ error: 'Ya existe un usuario con ese correo.' });
      }
      await em.query(`SELECT set_config('app.current_empresa_id', $1, true)`, [String(id)]);
      await em.query(
        `UPDATE public.empresa SET ${CAMPOS_EMPRESA.map((campo, i) => `${campo} = $${i + 2}`).join(', ')}, updated_at = now()
          WHERE id_empresa = $1`,
        [id, ...CAMPOS_EMPRESA.map((campo) => empresa[campo] || null)],
      );
      if (!usuario) return;
      const [propio] = await em.query('SELECT 1 FROM public.usuario WHERE id_usuario = $1 AND empresa_id = $2', [usuario.id, id]);
      if (!propio) throw new NotFoundException({ error: 'Ese usuario no es de esta empresa.' });
      await em.query(
        `UPDATE public.usuario SET nombre = $3, apellido = $4, email = $5, rol = $6,
                password_hash = COALESCE($7, password_hash), updated_at = now()
          WHERE id_usuario = $1 AND empresa_id = $2`,
        [usuario.id, id, usuario.nombre, usuario.apellido || null, usuario.email, usuario.rol, hash],
      );
    });
    return { id, actualizada: true };
  }

  private cambiosUsuario(origen: any) {
    const datos = textos(origen, CAMPOS_USUARIO, 'usuario', ['nombre', 'email']);
    if (datos.password) claveValida(datos.password);
    return {
      ...datos,
      id: entero(origen.id, 'El usuario', Number.MAX_SAFE_INTEGER),
      email: correo(datos.email),
      rol: rolValido(origen.rol),
    };
  }

  /** Empresa y su primer usuario, en una sola transacción; con `dias`, además su plazo de licencia. */
  async crear(datos: any) {
    const empresa = textos(datos?.empresa, CAMPOS_EMPRESA, 'empresa', ['nombre_comercial', 'nit']);
    const usuario = textos(datos?.usuario, CAMPOS_USUARIO, 'usuario', ['nombre', 'email', 'password']);
    const email = correo(usuario.email);
    const rol = rolValido(datos.usuario.rol);
    claveValida(usuario.password);
    // Lo que no se escriba se completa con lo que ya se sabe.
    empresa.razon_social ||= empresa.nombre_comercial;
    empresa.email = empresa.email ? correo(empresa.email) : email;
    empresa.pais ||= 'Colombia';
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
        [id, ...CAMPOS_EMPRESA.map((campo) => empresa[campo] || null)],
      );
      const [creado] = await em.query(
        `INSERT INTO public.usuario (empresa_id, nombre, apellido, email, password_hash, rol, estado)
         VALUES ($1, $2, $3, $4, $5, $6, 'activo') RETURNING id_usuario::int AS id`,
        [id, usuario.nombre, usuario.apellido || null, email, hash, rol],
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

  async fijarVencimiento(empresaId: unknown, venceEn: unknown) {
    const id = await this.existente(empresaId);
    const fecha = new Date(typeof venceEn === 'string' ? venceEn : Number.NaN);
    if (Number.isNaN(fecha.getTime())) throw new BadRequestException({ error: 'La fecha no es válida.' });
    await this.licencias.fijar(id, fecha);
    return { id, venceEn: fecha.toISOString() };
  }

  private async existente(empresaId: unknown): Promise<number> {
    const id = entero(empresaId, 'La empresa', Number.MAX_SAFE_INTEGER);
    const [fila] = await this.dataSource.query('SELECT 1 FROM public.empresa WHERE id_empresa = $1', [id]);
    if (!fila) throw new NotFoundException({ error: 'La empresa no existe.' });
    await this.licencias.asegurarTabla();
    return id;
  }
}
