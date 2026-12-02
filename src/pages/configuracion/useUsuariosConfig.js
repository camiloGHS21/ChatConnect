import { useCallback, useEffect, useState } from 'react';
import usuarioService, { mensajeDeError } from '@/services/usuarioService';

/** Estado y acciones de la sección Configuración ▸ Usuarios. */
export const useUsuariosConfig = () => {
  const [usuarios, setUsuarios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [ocupadoId, setOcupadoId] = useState(null);
  const [aviso, setAviso] = useState({ type: '', message: '' });

  const cargar = useCallback(async () => {
    try {
      setUsuarios(await usuarioService.listar());
    } catch (error) {
      setAviso({ type: 'danger', message: mensajeDeError(error, 'No se pudieron cargar los usuarios.') });
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  /** Devuelve true si se creó (para que el modal se cierre) y false si falló (queda abierto con el error). */
  const crear = async (datos) => {
    setAviso({ type: '', message: '' });
    try {
      const nuevo = await usuarioService.crear(datos);
      setUsuarios((prev) => [...prev, nuevo].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setAviso({ type: 'success', message: `Usuario ${nuevo.nombre} creado.` });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: mensajeDeError(error) };
    }
  };

  const actualizar = async (id, cambios, mensajeOk) => {
    setOcupadoId(id);
    setAviso({ type: '', message: '' });
    try {
      const actualizado = await usuarioService.actualizar(id, cambios);
      setUsuarios((prev) => prev.map((u) => (u.id === id ? actualizado : u)));
      setAviso({ type: 'success', message: mensajeOk });
      return { ok: true };
    } catch (error) {
      const mensaje = mensajeDeError(error);
      setAviso({ type: 'danger', message: mensaje });
      return { ok: false, error: mensaje };
    } finally {
      setOcupadoId(null);
    }
  };

  return { usuarios, cargando, ocupadoId, aviso, setAviso, crear, actualizar };
};
