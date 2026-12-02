# Documentación de la Fase 5 — Pruebas, despliegue y documentación

Entregables de la etapa 5 de la práctica (24/11/2026 – 03/12/2026).

| Archivo | Entregable |
|---|---|
| `Informe_Ejecucion_Resultados_Plan_de_Pruebas.pdf` | Informe de ejecución y resultados del plan de pruebas |
| `Manual_Tecnico_ChatConnect.pdf` | Manual Técnico, que incluye el procedimiento de despliegue en producción con Dokploy |
| `Manual_de_Usuario_ChatConnect.pdf` | Manual de Usuario del CRM |
| `Informe_Ejecucion_Resultados_Plan_de_Pruebas.docx` | Versión editable en Word del informe |
| `Manual_Tecnico_ChatConnect.docx` | Versión editable en Word del Manual Técnico |
| `Manual_de_Usuario_ChatConnect.docx` | Versión editable en Word del Manual de Usuario |

## Carpeta `fuentes/`

- Las fuentes HTML de cada documento y la hoja de estilos `estilo.css`.
- `img/`: capturas de pantalla, tomadas de las capturas base de Playwright con datos ficticios, y `img/evidencias/` con las evidencias de los defectos. `img/optimizado/` contiene las copias JPEG comprimidas que usan los PDF y los Word.
- `salidas-de-ejecucion/`: salidas en bruto de las suites del 26/11/2026 (`1-primera-ejecucion/` y `2-tras-correcciones-seguridad/`) con el resumen de cobertura del backend.
- `generar-pdf.mjs`: script para volver a generar los PDF después de editar el HTML.

Para regenerar los PDF, ejecute desde la raíz del repositorio (necesita `npx playwright install chromium`):

```bash
node "doc de pruebas/fuentes/generar-pdf.mjs" "doc de pruebas/fuentes" "doc de pruebas" "Informe_Ejecucion_Resultados_Plan_de_Pruebas.html:Informe de ejecución y resultados del plan de pruebas" "Manual_Tecnico_ChatConnect.html:Manual Técnico v1.0" "Manual_de_Usuario_ChatConnect.html:Manual de Usuario v1.0"
```
