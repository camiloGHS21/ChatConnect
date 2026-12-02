import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { ILike, Repository } from 'typeorm';
import { ROLES_ASIGNABLES, esRolAdmin, normalizarRol } from '../../login/roles.js';
import { ActualizarUsuarioDto, CrearUsuarioDto } from '../dto/usuario.dto.js';
import { UsuarioModel } from '../models/usuario.model.js';

const ESTADOS = ['activo', 'inactivo'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // límite real de bcrypt
const SALT_ROUNDS = 10;

/**
 * Gestión de usuarios de la empresa (RNF-05: roles Admin/Asesor). Todo queda acotado a la empresa
 * del token y nunca se expone `password_hash`.
 */
@Injectable()
export class UsuarioRepository {
  constructor(
    @InjectRepository(UsuarioModel)
    private readonly repo: Repository<UsuarioModel>,
  ) {}

  async listar(empresaId: number) {
    const usuarios = await this.repo.find({ where: { empresa_id: empresaId }, order: { nombre: 'ASC' } });
    return usuarios.map((u) => this.publico(u));
  }

  async crear(empresaId: number, dto: CrearUsuarioDto) {
    const nombre = this.textoRequerido(dto?.nombre, 'El nombre');
    const email = String(dto?.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email)) throw new BadRequestException('El correo electrónico no es válido');
    const rol = this.rolValido(dto?.rol);
    this.validarPassword(dto?.password);

    // El login identifica por correo: debe ser único en toda la plataforma, no solo en la empresa.
    if (await this.repo.findOne({ where: { email: ILike(email) } })) {
      throw new ConflictException('Ya existe un usuario con ese correo electrónico');
    }

    const usuario = this.repo.create({
      empresa_id: empresaId,
      nombre,
      apellido: dto.apellido?.trim() || undefined,
      email,
      password_hash: await bcrypt.hash(dto.password, SALT_ROUNDS),
      rol,
      estado: 'activo',
    });
    return this.publico(await this.repo.save(usuario));
  }

  async actualizar(empresaId: number, id: number, dto: ActualizarUsuarioDto, actorId?: number) {
    const usuario = await this.repo.findOne({ where: { id, empresa_id: empresaId } });
    if (!usuario) throw new NotFoundException('Usuario no encontrado');

    const nuevoRol = dto?.rol !== undefined ? this.rolValido(dto.rol) : undefined;
    const nuevoEstado = dto?.estado !== undefined ? this.estadoValido(dto.estado) : undefined;
    const cambiaRol = nuevoRol !== undefined && nuevoRol !== normalizarRol(usuario.rol);
    const cambiaEstado = nuevoEstado !== undefined && nuevoEstado !== usuario.estado;

    if (Number(usuario.id) === actorId && (cambiaRol || cambiaEstado)) {
      throw new BadRequestException('No puedes cambiar tu propio rol ni desactivar tu propia cuenta');
    }
    const dejaDeSerAdminActivo =
      esRolAdmin(usuario.rol) && usuario.estado === 'activo' &&
      ((cambiaRol && nuevoRol !== undefined && !esRolAdmin(nuevoRol)) || nuevoEstado === 'inactivo');
    if (dejaDeSerAdminActivo && (await this.otrosAdminsActivos(empresaId, Number(usuario.id))) === 0) {
      throw new BadRequestException('La empresa debe conservar al menos un administrador activo');
    }

    if (dto?.nombre !== undefined) usuario.nombre = this.textoRequerido(dto.nombre, 'El nombre');
    if (dto?.apellido !== undefined) usuario.apellido = dto.apellido.trim() || undefined;
    if (nuevoRol !== undefined) usuario.rol = nuevoRol;
    if (nuevoEstado !== undefined) usuario.estado = nuevoEstado;
    if (dto?.password !== undefined) {
      this.validarPassword(dto.password);
      usuario.password_hash = await bcrypt.hash(dto.password, SALT_ROUNDS);
    }
    return this.publico(await this.repo.save(usuario));
  }

  private async otrosAdminsActivos(empresaId: number, excluirId: number): Promise<number> {
    const activos = await this.repo.find({ where: { empresa_id: empresaId, estado: 'activo' } });
    return activos.filter((u) => Number(u.id) !== excluirId && esRolAdmin(u.rol)).length;
  }

  private textoRequerido(valor: unknown, etiqueta: string): string {
    const texto = typeof valor === 'string' ? valor.trim() : '';
    if (!texto) throw new BadRequestException(`${etiqueta} es obligatorio`);
    return texto;
  }

  private rolValido(valor: unknown): string {
    const rol = normalizarRol(valor);
    if (!(ROLES_ASIGNABLES as readonly string[]).includes(rol)) {
      throw new BadRequestException(`El rol debe ser: ${ROLES_ASIGNABLES.join(' o ')}`);
    }
    return rol;
  }

  private estadoValido(valor: unknown): string {
    const estado = String(valor ?? '').trim().toLowerCase();
    if (!ESTADOS.includes(estado)) throw new BadRequestException('El estado debe ser activo o inactivo');
    return estado;
  }

  private validarPassword(valor: unknown): asserts valor is string {
    if (typeof valor !== 'string' || valor.length < MIN_PASSWORD) {
      throw new BadRequestException(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`);
    }
    if (valor.length > MAX_PASSWORD) {
      throw new BadRequestException(`La contraseña no puede superar ${MAX_PASSWORD} caracteres`);
    }
  }

  private publico(u: UsuarioModel) {
    return {
      id: Number(u.id),
      nombre: u.nombre,
      apellido: u.apellido ?? '',
      email: u.email,
      rol: normalizarRol(u.rol) === 'usuario' ? 'administrador' : normalizarRol(u.rol),
      estado: u.estado,
      ultimo_login: u.ultimo_login ?? null,
      created_at: u.created_at ?? null,
    };
  }
}
