
import { Card, Badge } from 'react-bootstrap';
import DropzoneFormInput from '@/components/form/DropzoneFormInput';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

const DropzoneGalleryCard = ({ onFileUpload, isOptimizing }) => {
  return (
    <Card className="border shadow-none mb-3 bg-light-subtle rounded-3">
      <Card.Body className="p-3">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h6 className="fs-14 fw-bold text-body mb-0">Galería de Imágenes del Producto</h6>
          <Badge bg="success-subtle" className="text-success border border-success-subtle fs-11 d-flex align-items-center gap-1">
            <IconifyIcon icon="bx:check-shield" />
            Optimizado para Meta (1:1, &lt; 500 KB)
          </Badge>
        </div>

        <DropzoneFormInput
          iconProps={{
            icon: isOptimizing ? 'bx:loader-alt' : 'bx:cloud-upload',
            height: 44,
            width: 44,
            className: `text-primary mb-2 ${isOptimizing ? 'bx-spin' : ''}`,
          }}
          text={isOptimizing ? 'Optimizando imágenes para Meta (1:1 cuadrado, menos de 500 KB)...' : 'Arrastra imágenes aquí o haz clic para buscar'}
          helpText={
            <span className="text-muted fs-12 d-block mt-1">
              ✨ Se redimensionan automáticamente a proporción <strong>1:1 cuadrada (1000x1000 px)</strong> y se comprimen en <strong>WebP (&lt; 500 KB)</strong> para aprobación ultra-rápida en WhatsApp.
            </span>
          }
          showPreview={false}
          onFileUpload={onFileUpload}
        />
      </Card.Body>
    </Card>
  );
};

export default DropzoneGalleryCard;
