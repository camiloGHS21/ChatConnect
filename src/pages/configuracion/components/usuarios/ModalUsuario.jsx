import { useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';

const VACIO = { nombre: '', apellido: '', email: '', password: '', rol: 'asesor' };

/** Alta de un usuario (modo "crear") o restablecimiento de contraseña (modo "clave"). */
const ModalUsuario = ({ modo, usuario, onHide, onCrear, onCambiarClave }) => {
  const [form, setForm] = useState(VACIO);
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const esClave = modo === 'clave';
  const set = (campo) => (e) => setForm((prev) => ({ ...prev, [campo]: e.target.value }));

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    const password = esClave ? clave : form.password;
    if (password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    setGuardando(true);
    const r = esClave ? await onCambiarClave(clave) : await onCrear({ ...form, nombre: form.nombre.trim(), email: form.email.trim() });
    setGuardando(false);
    if (r?.ok) onHide();
    else setError(r?.error || 'No se pudo guardar.');
  };

  return (
    <Modal show onHide={onHide} centered>
      <Form onSubmit={enviar}>
        <Modal.Header closeButton>
          <Modal.Title className="fs-16">{esClave ? `Restablecer contraseña de ${usuario?.nombre}` : 'Nuevo usuario'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {error && <Alert variant="danger" className="py-2 fs-13">{error}</Alert>}
          {esClave ? (
            <Form.Group>
              <Form.Label className="fs-13">Nueva contraseña</Form.Label>
              <Form.Control type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Mínimo 8 caracteres" />
            </Form.Group>
          ) : (
            <>
              <Form.Group className="mb-3">
                <Form.Label className="fs-13">Nombre *</Form.Label>
                <Form.Control value={form.nombre} onChange={set('nombre')} />
              </Form.Group>
              <Form.Group className="mb-3">
                <Form.Label className="fs-13">Apellido</Form.Label>
                <Form.Control value={form.apellido} onChange={set('apellido')} />
              </Form.Group>
              <Form.Group className="mb-3">
                <Form.Label className="fs-13">Correo electrónico *</Form.Label>
                <Form.Control type="email" value={form.email} onChange={set('email')} />
              </Form.Group>
              <Form.Group className="mb-3">
                <Form.Label className="fs-13">Contraseña inicial *</Form.Label>
                <Form.Control type="password" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="Mínimo 8 caracteres" />
              </Form.Group>
              <Form.Group>
                <Form.Label className="fs-13">Rol *</Form.Label>
                <Form.Select value={form.rol} onChange={set('rol')} aria-label="Rol">
                  <option value="asesor">Asesor — atiende chat, pedidos y clientes</option>
                  <option value="administrador">Administrador — acceso total</option>
                </Form.Select>
              </Form.Group>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="light" onClick={onHide} disabled={guardando}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={guardando}>
            {guardando && <Spinner size="sm" className="me-2" />}
            {esClave ? 'Restablecer' : 'Crear usuario'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default ModalUsuario;
