import { Form, InputGroup, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

const ChatInputBar = ({
  inputText,
  setInputText,
  onSendMessage,
  onOpenSendCollection,
  sending,
  mode = 'ia',
  ventanaServicio,
  noteMode = false,
  onToggleNote = () => {},
}) => {
  const isBloqueadoPorVentana = Boolean(ventanaServicio && !ventanaServicio.activa);
  const isModoIA = mode === 'ia';
  // La nota interna no sale por WhatsApp: no depende del modo IA ni de la ventana de 24 h.
  const isDeshabilitado = sending || isBloqueadoPorVentana || isModoIA;
  const isInputDeshabilitado = noteMode ? sending : isDeshabilitado;

  const quickTemplates = [
    { label: '📄 Enviar Catálogo', text: '¡Hola! Te compartimos nuestro catálogo oficial con precios y disponibilidad en tiempo real.' },
    { label: '🚚 Despacho Inmediato', text: 'Tenemos disponibilidad inmediata en bodega para despacho el día de hoy.' },
    { label: '💳 Métodos de Pago', text: 'Aceptamos transferencia (Bancolombia, Nequi, Daviplata) o pago contra entrega.' },
  ];

  const getPlaceholder = () => {
    if (noteMode) {
      return 'Escribe una nota interna (solo la ve tu equipo, no se envía al cliente)...';
    }
    if (isModoIA) {
      return 'Modo Bot IA activo. Cambia a Asesor para poder escribir...';
    }
    if (isBloqueadoPorVentana) {
      return 'Esperando respuesta del cliente para poder contestar...';
    }
    return 'Escribe un mensaje como Asesor...';
  };

  return (
    <div className="p-3 bg-body border-top">
      <div className="btn-group btn-group-sm mb-2" role="group" aria-label="Tipo de mensaje">
        <Button variant={noteMode ? 'outline-primary' : 'primary'} className="fs-12" onClick={() => noteMode && onToggleNote()}>
          Responder al cliente
        </Button>
        <Button variant={noteMode ? 'warning' : 'outline-warning'} className="fs-12" onClick={() => !noteMode && onToggleNote()}>
          📝 Nota interna
        </Button>
      </div>

      {/* Sugerencias Rápidas y Botón de Catálogo */}
      <div className="d-flex align-items-center gap-2 mb-2 overflow-auto pb-1">
        <Button
          variant={isDeshabilitado || noteMode ? 'secondary' : 'success'}
          size="sm"
          className="text-nowrap py-1 px-2 fs-11 d-flex align-items-center gap-1 shadow-sm"
          onClick={onOpenSendCollection}
          disabled={isDeshabilitado || noteMode}
        >
          <IconifyIcon icon="bxl:whatsapp" className="fs-14" />
          <strong>📦 Enviar Producto / Catálogo</strong>
        </Button>

        <span className="fs-11 text-muted text-nowrap ms-1">Respuestas:</span>
        {quickTemplates.map((t) => (
          <Button
            key={t.label}
            variant="outline-secondary"
            size="sm"
            className="fs-11 text-nowrap py-0 px-2"
            onClick={() => setInputText(t.text)}
            disabled={isDeshabilitado || noteMode}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {/* Input de Texto y Botón Enviar */}
      <Form onSubmit={onSendMessage}>
        <InputGroup>
          <Button
            variant="outline-success"
            type="button"
            title="Enviar Producto o Categorías"
            onClick={onOpenSendCollection}
            disabled={isDeshabilitado || noteMode}
            className="border-end-0"
          >
            <IconifyIcon icon="bx:package" className="fs-18" />
          </Button>

          <Form.Control
            type="text"
            placeholder={getPlaceholder()}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={isInputDeshabilitado}
            maxLength={noteMode ? 1000 : undefined}
          />

          <Button
            variant={noteMode ? 'warning' : isModoIA ? 'secondary' : 'success'}
            type="submit"
            disabled={isInputDeshabilitado || !inputText.trim()}
            className="d-flex align-items-center gap-1 px-3 shadow-sm"
          >
            <IconifyIcon icon={noteMode ? 'bx:note' : 'mdi:send'} className="fs-16" />
            <span>{noteMode ? 'Guardar nota' : 'Enviar'}</span>
          </Button>
        </InputGroup>
      </Form>
    </div>
  );
};

export default ChatInputBar;
