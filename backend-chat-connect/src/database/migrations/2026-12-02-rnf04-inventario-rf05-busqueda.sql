-- ============================================================================
-- Migración para bases de datos YA creadas con "docs/Creacion de Base De datos ChatConnect v1.sql".
-- (En una base nueva no hace falta: el script principal ya incluye ambos cambios.)
--
--   RNF-04  Lo reservado nunca supera la existencia.
--   RF-05   Índice de búsqueda textual en español sobre el catálogo.
--
-- Es idempotente: se puede ejecutar más de una vez. Hágase un respaldo antes de ejecutarla.
--   psql -d chatbotDatabase -f 2026-12-02-rnf04-inventario-rf05-busqueda.sql
-- ============================================================================

-- 1) Filas que hoy romperían la regla. Si la consulta devuelve filas, corríjalas ANTES del paso 2
--    (p. ej. subir la existencia o bajar lo reservado según el pedido real).
SELECT id_inventario, empresa_id, producto_id, existencia, reservado
  FROM public.inventario
 WHERE reservado > existencia;

-- 2) La restricción se crea NOT VALID: protege desde ya las escrituras nuevas sin fallar por datos viejos.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'inventario_reservado_lte_existencia_check'
       AND conrelid = 'public.inventario'::regclass
  ) THEN
    ALTER TABLE public.inventario
      ADD CONSTRAINT inventario_reservado_lte_existencia_check
      CHECK (reservado <= existencia) NOT VALID;
  END IF;
END $$;

-- 3) Cuando el paso 1 no devuelva filas, valide también los datos existentes:
--    ALTER TABLE public.inventario VALIDATE CONSTRAINT inventario_reservado_lte_existencia_check;

-- 4) Índice GIN de búsqueda en español (RF-05).
CREATE INDEX IF NOT EXISTS idx_producto_busqueda_es
    ON public.producto
    USING GIN (to_tsvector('spanish',
        coalesce(nombre, '') || ' ' || coalesce(descripcion_corta, '') || ' ' || coalesce(codigo_interno, '')));
