import { useState } from 'react';
import { Alert, Badge, Button, Card, Form, Table } from 'react-bootstrap';
import { useAuthContext } from '@/context/useAuthContext';
import { ETIQUETA_ROL, ROL_ADMIN, ROL_ASESOR } from '@/helpers/roles';
import { useUsuariosConfig } from '../../useUsuariosConfig';
import ModalUsuario from './ModalUsuario';
import { SkeletonTable } from '@/components/skeleton';

const fechaCorta = (valor) => (valor ? new Date(valor).toLocaleString('es-CO') : 'Nunca');

/** Configuración ▸ Usuarios: el administrador crea y administra Admins y Asesores de su empresa. */
const UsuariosConfigTab = () => {
  const { user: sesion } = useAuthContext();
  const miId = Number(sesion?.user?.id);
  const { usuarios, cargando, ocupadoId, aviso, setAviso, crear, actualizar } = useUsuariosConfig();
  const [modal, setModal] = useState(null); // { modo: 'crear' } | { modo: 'clave', usuario }

  if (cargando) return <SkeletonTable label="Cargando usuarios…" columnas={['Usuario', 'Correo', 'Rol', 'Estado', 'Acciones']} celdas={['avatar', 60, 'badge', 'badge', 'acciones']} />;

  return (
    <>
      {aviso.message && (
        <Alert variant={aviso.type} dismissible onClose={() => setAviso({ type: '', message: '' })} className="py-2 fs-13">
          {aviso.message}
        </Alert>
      )}
      <Card>
        <Card.Body>
          <div className="d-flex align-items-center justify-content-between mb-3 gap-3 flex-wrap">
            <div>
              <h6 className="mb-0 fs-14">Usuarios de la empresa</h6>
              <p className="text-muted fs-12 mb-0">
                El <strong>Asesor</strong> atiende chat, pedidos y clientes. El <strong>Administrador</strong> además gestiona catálogo, inventario, configuración y usuarios.
              </p>
            </div>
            <Button size="sm" variant="primary" onClick={() => setModal({ modo: 'crear' })}>Nuevo usuario</Button>
          </div>

          <div className="table-responsive">
            <Table hover className="align-middle fs-13 mb-0">
              <thead>
                <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {usuarios.map((u) => {
                  const soyYo = u.id === miId;
                  const activo = u.estado === 'activo';
                  return (
                    <tr key={u.id}>
                      <td>{[u.nombre, u.apellido].filter(Boolean).join(' ')}{soyYo && <Badge bg="light" text="dark" className="ms-2">Tú</Badge>}</td>
                      <td className="text-break">{u.email}</td>
                      <td style={{ minWidth: 150 }}>
                        <Form.Select
                          size="sm"
                          aria-label={`Rol de ${u.nombre}`}
                          value={u.rol}
                          disabled={soyYo || ocupadoId === u.id}
                          onChange={(e) => actualizar(u.id, { rol: e.target.value }, `Rol de ${u.nombre} actualizado.`)}
                        >
                          <option value={ROL_ADMIN}>{ETIQUETA_ROL[ROL_ADMIN]}</option>
                          <option value={ROL_ASESOR}>{ETIQUETA_ROL[ROL_ASESOR]}</option>
                        </Form.Select>
                      </td>
                      <td><Badge bg={activo ? 'success-subtle' : 'secondary-subtle'} className={activo ? 'text-success' : 'text-secondary'}>{activo ? 'Activo' : 'Inactivo'}</Badge></td>
                      <td className="text-muted">{fechaCorta(u.ultimo_login)}</td>
                      <td className="text-end text-nowrap">
                        <Button size="sm" variant="outline-secondary" className="me-2" onClick={() => setModal({ modo: 'clave', usuario: u })}>Contraseña</Button>
                        <Button
                          size="sm"
                          variant={activo ? 'outline-danger' : 'outline-success'}
                          disabled={soyYo || ocupadoId === u.id}
                          onClick={() => actualizar(u.id, { estado: activo ? 'inactivo' : 'activo' }, `${u.nombre} ${activo ? 'desactivado' : 'activado'}.`)}
                        >
                          {activo ? 'Desactivar' : 'Activar'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
          <p className="text-muted fs-11 mt-3 mb-0">
            Un usuario desactivado no puede iniciar sesión; si ya tenía una sesión abierta, el acceso termina cuando esta expire. La empresa siempre conserva al menos un administrador activo.
          </p>
        </Card.Body>
      </Card>

      {modal && (
        <ModalUsuario
          modo={modal.modo}
          usuario={modal.usuario}
          onHide={() => setModal(null)}
          onCrear={crear}
          onCambiarClave={(password) => actualizar(modal.usuario.id, { password }, `Contraseña de ${modal.usuario.nombre} restablecida.`)}
        />
      )}
    </>
  );
};

export default UsuariosConfigTab;
