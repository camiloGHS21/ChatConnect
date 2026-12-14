import { useState } from 'react';
import { Alert, Button, Card, Form, Spinner } from 'react-bootstrap';
import licenciaService from '@/services/licenciaService';
import { mensajeDeError } from '@/services/usuarioService';

/** Bloqueo por licencia vencida: solo se sale renovando con un código nuevo o cerrando sesión. */
export default function PantallaLicencia({ venceEn, puedeRenovar, onRenovada, onSalir }) {
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const renovar = async (evento) => {
    evento.preventDefault();
    setEnviando(true);
    setError('');
    try {
      onRenovada(await licenciaService.activar(codigo.trim()));
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo renovar la licencia.'));
      setEnviando(false);
    }
  };

  return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center p-3 bg-light">
      <Card className="shadow-sm w-100" style={{ maxWidth: 440 }}>
        <Card.Body className="p-4 text-center">
          <h4 className="mb-2">Tu licencia venció</h4>
          <p className="text-muted">
            {venceEn ? `Venció el ${new Date(venceEn).toLocaleDateString('es-CO', { dateStyle: 'long' })}. ` : ''}
            {puedeRenovar
              ? 'Escribe la nueva licencia para seguir usando el sistema.'
              : 'Pide a un administrador de tu empresa que la renueve.'}
          </p>
          {error && <Alert variant="danger" className="py-2 text-start">{error}</Alert>}
          {puedeRenovar && (
            <Form onSubmit={renovar}>
              <Form.Control
                autoFocus
                className="text-center mb-3"
                aria-label="Código de licencia"
                placeholder="Código de licencia"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                maxLength={64}
              />
              <Button type="submit" className="w-100" disabled={enviando || !codigo.trim()}>
                {enviando ? <Spinner size="sm" /> : 'Renovar licencia'}
              </Button>
            </Form>
          )}
          <Button variant="link" className="mt-2 text-muted" onClick={onSalir}>Cerrar sesión</Button>
        </Card.Body>
      </Card>
    </div>
  );
}
