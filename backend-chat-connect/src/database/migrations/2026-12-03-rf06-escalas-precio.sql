-- ============================================================================
-- Migración para bases de datos YA creadas con "docs/Creacion de Base De datos ChatConnect v1.sql".
-- (En una base nueva no hace falta: el script principal ya la incluye.)
--
--   RF-06  Escalas de precio por cantidad: índice de consulta y función public.precio_vigente().
--
-- Es idempotente. Hágase un respaldo antes de ejecutarla.
--   psql -d chatbotDatabase -f 2026-12-03-rf06-escalas-precio.sql
-- ============================================================================

-- RF-06: escalas de precio por cantidad (tabla public.precio).
CREATE INDEX IF NOT EXISTS idx_precio_escala_lookup
    ON public.precio (empresa_id, producto_id, lista_precio_id, cantidad_minima);

-- Precio unitario aplicable a p_cantidad unidades: escala activa y vigente de la lista (la de mayor cantidad
-- mínima si hay varias) -> precio de la lista del producto -> precio con impuesto del producto.
-- La usa n8n (SELECT public.precio_vigente(empresa, producto, lista, cantidad)) y equivale a
-- EscalaPrecioRepository.calcular del CRM.
CREATE OR REPLACE FUNCTION public.precio_vigente(
    p_empresa_id BIGINT,
    p_producto_id BIGINT,
    p_lista_precio_id BIGINT,
    p_cantidad INTEGER DEFAULT 1,
    p_fecha TIMESTAMPTZ DEFAULT now()
) RETURNS NUMERIC
LANGUAGE sql STABLE AS $fn$
    SELECT COALESCE(
        (SELECT pr.precio
           FROM public.precio pr
          WHERE pr.empresa_id = p_empresa_id AND pr.producto_id = p_producto_id
            AND pr.lista_precio_id = p_lista_precio_id AND pr.activo
            AND pr.cantidad_minima <= p_cantidad
            AND (pr.cantidad_maxima IS NULL OR pr.cantidad_maxima >= p_cantidad)
            AND (pr.fecha_inicio IS NULL OR pr.fecha_inicio <= p_fecha)
            AND (pr.fecha_fin IS NULL OR pr.fecha_fin >= p_fecha)
          ORDER BY pr.cantidad_minima DESC, pr.id_precio DESC
          LIMIT 1),
        (SELECT plp.precio_venta
           FROM public.producto_lista_precio plp
           JOIN public.producto p ON p.id_producto = plp.producto_id
          WHERE plp.producto_id = p_producto_id AND plp.lista_precio_id = p_lista_precio_id
            AND plp.estado = 'activo' AND p.empresa_id = p_empresa_id),
        (SELECT p.precio_impuesto
           FROM public.producto p
          WHERE p.id_producto = p_producto_id AND p.empresa_id = p_empresa_id)
    );
$fn$;
