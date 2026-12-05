import { useState } from 'react';
import { Alert } from 'react-bootstrap';
import DropzoneGalleryCard from '@/components/producto/gallery/DropzoneGalleryCard';
import GalleryImagesGrid from '@/components/producto/gallery/GalleryImagesGrid';
import { prepararImagenProducto } from '@/utils/imageOptimizer';

const FinishAndGalleryForm = ({
  formData,
  updateField,
  triggerDeleteConfirm,
}) => {
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const handleFilesFromDropzone = async (acceptedFiles) => {
    if (!acceptedFiles || !acceptedFiles.length) return;
    setIsOptimizing(true);
    setUploadError('');
    try {
      const resultados = await Promise.allSettled(acceptedFiles.map(prepararImagenProducto));
      const currentImages = formData.imagenes || [];
      const newImages = resultados
        .filter((r) => r.status === 'fulfilled')
        .map((r, idx) => ({
          ...r.value,
          id: Date.now() + idx,
          principal: currentImages.length === 0 && idx === 0,
          orden: currentImages.length + idx + 1,
        }));
      if (newImages.length) updateField('imagenes', [...currentImages, ...newImages]);

      const fallidas = acceptedFiles.filter((_, idx) => resultados[idx].status === 'rejected');
      if (fallidas.length) {
        setUploadError(`No se pudo cargar: ${fallidas.map((f) => f.name).join(', ')}. Prueba con una imagen JPG, PNG o WebP.`);
      }
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleSetPrincipalImage = (id) => {
    const updated = (formData.imagenes || []).map((img) => ({
      ...img,
      principal: img.id === id,
    }));
    updateField('imagenes', updated);
  };

  const handleRemoveImage = (id) => {
    const updated = (formData.imagenes || []).filter((img) => img.id !== id);
    if (updated.length > 0 && !updated.some((img) => img.principal)) {
      updated[0].principal = true;
    }
    updateField('imagenes', updated);
  };

  const handleUpdateImageOrder = (id, newOrder) => {
    const updated = (formData.imagenes || []).map((img) => {
      if (img.id === id) {
        return { ...img, orden: parseInt(newOrder) || 1 };
      }
      return img;
    });
    updateField('imagenes', updated);
  };

  return (
    <div className="product-finish-gallery-form">
      <div className="mb-3">
        <h5 className="card-title mb-1">Galería de Imágenes</h5>
        <p className="text-muted fs-14 mb-0">
          Arrastra o selecciona las imágenes del producto y define la foto principal del catálogo
        </p>
      </div>

      <DropzoneGalleryCard
        onFileUpload={handleFilesFromDropzone}
        isOptimizing={isOptimizing}
      />

      {uploadError && (
        <Alert variant="danger" className="py-2 fs-13" dismissible onClose={() => setUploadError('')}>
          {uploadError}
        </Alert>
      )}

      <GalleryImagesGrid
        imagenes={formData.imagenes || []}
        onSetPrincipal={handleSetPrincipalImage}
        onRemoveImage={handleRemoveImage}
        onUpdateOrder={handleUpdateImageOrder}
        triggerDeleteConfirm={triggerDeleteConfirm}
      />
    </div>
  );
};

export default FinishAndGalleryForm;
