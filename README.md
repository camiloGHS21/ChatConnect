# ChatConnect

Plataforma multitenant de atención comercial y gestión de pedidos por WhatsApp. Cada empresa atiende a sus clientes desde su propio número de WhatsApp Business: un agente conversacional responde preguntas sobre el catálogo y toma pedidos, y los asesores pueden intervenir desde un CRM web en el que también se administran productos, precios, impuestos, inventario, clientes y pedidos.

Proyecto desarrollado en la práctica empresarial en **Integraciones y Desarrollo Tecnológicos S.A.S.**, como parte del programa de **Ingeniería en Informática de la Universidad de Caldas** (periodo 2026-2).

## Arquitectura

```mermaid
flowchart LR
    Cliente([Cliente en WhatsApp]) <--> Meta[WhatsApp Business Cloud API<br/>Meta]
    Meta <--> N8N[n8n + Gemini<br/>agente conversacional]
    N8N <--> DB[(PostgreSQL 16)]
    Asesor([Asesor / administrador]) <--> CRM[CRM<br/>React + Vite]
    CRM <--> API[API REST<br/>NestJS + Fastify + TypeORM]
    API <--> DB
    API <--> Meta
```

- **Canal**: WhatsApp Business Cloud API de Meta recibe y entrega los mensajes de los clientes.
- **Orquestación**: un flujo de n8n identifica la empresa por el número que recibe el mensaje, consulta el catálogo y usa Gemini para conversar y registrar pedidos.
- **Datos**: PostgreSQL 16 es la única fuente de verdad. Cada registro pertenece a una empresa (`empresa_id`) y las claves foráneas compuestas y los triggers impiden mezclar datos entre empresas.
- **CRM**: aplicación React (Vite) para asesores y administradores: panel, chat con modo IA/asesor, catálogo, inventario, clientes, pedidos y configuración.
- **API**: NestJS sobre Fastify con TypeORM. Sigue el flujo `Controller → Repository → PostgreSQL`, autentica con JWT, aplica roles por empresa (administrador y asesor) y protege el inicio de sesión con CSRF y límite de intentos. También sincroniza el catálogo con Meta.

## Estructura del repositorio

```text
ChatConnect/
├── src/                    CRM (React + Vite)
│   ├── pages/              Vistas: catalogo, chat, clientes, configuracion,
│   │                       dashboard, inventario, pedidos, sign-in
│   ├── components/         Componentes reutilizables
│   ├── services/           Clientes HTTP de cada módulo de la API
│   ├── helpers/            Cliente HTTP, sesión y utilidades
│   ├── context/ hooks/     Estado global y hooks compartidos
│   ├── layouts/ views/     Estructura de página
│   └── assets/             Estilos, imágenes y datos de demostración
├── backend-chat-connect/   API (NestJS + TypeORM)
│   ├── src/                Un módulo por dominio: login, usuario, empresa, producto,
│   │                       escala-precio, inventario, pedido, cliente, consecutivo,
│   │                       chat-nota, meta-whatsapp, dashboard y database
│   ├── src/database/       Conexión, semillas y migraciones SQL
│   ├── test/               Pruebas de integración HTTP (*.e2e-spec.ts)
│   ├── docs/               Notas técnicas de la API
│   └── Dockerfile          Imagen de la API
├── e2e/                    Pruebas end-to-end y de regresión visual (Playwright)
│   └── baselines/          Capturas de referencia de la regresión visual
├── docs/
│   ├── Creacion de Base De datos ChatConnect v1.sql    Esquema completo de la base
│   ├── Documento de Especificación de Requisitos de Software (SRS) ChatConnect.docx
│   └── pruebas/            Informe de pruebas, Manual Técnico y Manual de Usuario
├── public/                 Archivos estáticos del CRM
├── scripts/                Utilidades de desarrollo (detener servidores, íconos de prueba)
├── Dockerfile.crm          Imagen del CRM (nginx)
└── playwright.config.js    Configuración de Playwright
```

## Requisitos

- Node.js 24
- PostgreSQL 16
- [Bun](https://bun.sh) 1.x: el frontend fija sus dependencias en `bun.lock` y `npm run dev` arranca la API con Bun. Sin Bun, la API se puede arrancar con `npm run start:dev:node` dentro de `backend-chat-connect`.

## Instalación y ejecución local

1. **Dependencias**

   ```bash
   bun install
   npm --prefix backend-chat-connect ci
   ```

2. **Base de datos.** Cree la base y cargue el esquema:

   ```bash
   createdb chatbotDatabase
   psql -d chatbotDatabase -f "docs/Creacion de Base De datos ChatConnect v1.sql"
   ```

   En una base creada con una versión anterior del esquema, aplique en orden los scripts de `backend-chat-connect/src/database/migrations/`.

3. **Variables de entorno.** Copie los ejemplos y complete los valores (ver la sección siguiente):

   ```bash
   cp .env.example .env.local
   cp backend-chat-connect/.env.example backend-chat-connect/.env
   ```

4. **Usuario administrador inicial.** Crea el usuario definido en `DEFAULT_USER_*` si no existe:

   ```bash
   npm --prefix backend-chat-connect run seed
   ```

5. **Ejecución**

   ```bash
   npm run dev
   ```

   Arranca el CRM en `http://localhost:5173` y la API en `http://localhost:3000`. También se pueden arrancar por separado con `npm run dev:front` y `npm run dev:back`, y detener ambos con `npm run stop`.

Para compilar: `npm run build` (CRM en `dist/` y API en `backend-chat-connect/dist/`).

## Variables de entorno

Los valores no se versionan: cada entorno usa su propio `.env`. Los ejemplos completos están en [`.env.example`](.env.example) y [`backend-chat-connect/.env.example`](backend-chat-connect/.env.example).

**CRM** (`.env.local`)

| Variable | Uso |
|---|---|
| `VITE_API_URL` | URL de la API. Vite la incrusta al compilar. |

**API** (`backend-chat-connect/.env`)

| Grupo | Variables |
|---|---|
| Servidor | `PORT`, `NODE_ENV`, `CORS_ORIGIN` |
| Base de datos | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` |
| Autenticación | `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_SECRET` |
| Administrador inicial | `DEFAULT_USER_EMAIL`, `DEFAULT_USER_PASSWORD`, `DEFAULT_USER_NAME`, `DEFAULT_USER_LASTNAME`, `DEFAULT_USER_ROLE` |
| Meta WhatsApp Cloud API | `META_APP_ID`, `META_APP_SECRET`, `META_EMBEDDED_SIGNUP_CONFIG_ID`, `META_PERMANENT_TOKEN`, `META_API_VERSION`, `META_WABA_ID`, `META_BUSINESS_ID`, `META_CATALOG_ID`, `META_PHONE_NUMBER_ID`, `META_PHONE_NUMBER`, `META_WEBHOOK_VERIFY_TOKEN` |
| Imágenes del catálogo | `FREEIMAGE_API_KEY` |

## Pruebas

El proyecto tiene cinco suites. Las pruebas usan dobles de la base de datos y de los servicios externos, así que no necesitan PostgreSQL ni credenciales de Meta.

| Suite | Herramienta | Comando |
|---|---|---|
| Unitarias y funcionales del CRM | `node:test` | `npm test` |
| Unitarias de la API | Vitest | `npm run test:back` |
| Integración HTTP de la API | Vitest + Fastify | `npm run test:back:http` |
| End-to-end del CRM (escritorio, tableta y móvil) | Playwright | `npm run test:browser` |
| Regresión visual (17 pantallas × 3 resoluciones) | Playwright | `npm run test:visual` |

- Antes de la primera ejecución de Playwright: `npx playwright install chromium`.
- Cobertura de la API: `npm run test:back:coverage`.
- Todas las suites seguidas: `npm run test:all`.
- Las capturas de referencia de la regresión visual están en `e2e/baselines/` y se regeneran con `npm run test:visual:update`.

## Despliegue

La API y el CRM tienen su propia imagen de Docker:

- `backend-chat-connect/Dockerfile`: contexto `backend-chat-connect/`, expone el puerto 3000.
- `Dockerfile.crm`: contexto en la raíz, recibe `VITE_API_URL` como argumento de construcción y sirve el CRM con nginx en el puerto 80.

El procedimiento completo en Hostinger con Dokploy, Traefik y Let's Encrypt, junto con la verificación posterior al despliegue, está en el capítulo 11 del Manual Técnico.

## Documentación

- [Especificación de Requisitos de Software (SRS)](docs/Documento%20de%20Especificaci%C3%B3n%20de%20Requisitos%20de%20Software%20(SRS)%20ChatConnect.docx)
- [Script de creación de la base de datos](docs/Creacion%20de%20Base%20De%20datos%20ChatConnect%20v1.sql)
- [Informe de ejecución y resultados del plan de pruebas](docs/pruebas/Informe_Ejecucion_Resultados_Plan_de_Pruebas.pdf)
- [Manual Técnico](docs/pruebas/Manual_Tecnico_ChatConnect.pdf)
- [Manual de Usuario](docs/pruebas/Manual_de_Usuario_ChatConnect.pdf)
- [Documentación de la API](backend-chat-connect/README.md)

El flujo de n8n y los manuales forman parte de los anexos del informe final de la práctica.

## Autor

**Camilo Grajales Holguín**
