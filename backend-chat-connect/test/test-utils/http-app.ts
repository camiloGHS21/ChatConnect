import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import cookie from '@fastify/cookie';
import csrf from '@fastify/csrf-protection';
import helmet from '@fastify/helmet';
import { vi } from 'vitest';
import { CsrfGuard } from '../../src/login/guards/csrf.guard.js';

// Sin emitDecoratorMetadata (p. ej. en Vitest con oxc) el ThrottlerGuard real no resuelve su Reflector:
// se declara el token del 3.er parámetro para poder montar los guards de producción en estas pruebas.
Reflect.defineMetadata('design:paramtypes', [Object, Object, Reflector], ThrottlerGuard);

export const TEST_ORIGIN = 'http://localhost:5173';
export const TEST_JWT_SECRET = 'http-tests-only-not-a-deployment-secret';

type Dependency = { provide: Type; useValue: object };

export function mockMethods<const K extends string>(...names: K[]) {
  return Object.fromEntries(names.map((name) => [name, vi.fn()])) as Record<
    K,
    ReturnType<typeof vi.fn>
  >;
}

/** HTTP contract harness, not AppModule/DB integration. Never listens on a port. */
export async function createHttpApp(
  controller: Type,
  dependencies: Dependency[],
  /** Guards globales extra, en el mismo orden que en producción (p. ej. JwtAuthGuard). */
  options: {
    globalGuards?: Type[];
    rawBody?: boolean;
    antesDeIniciar?: (app: NestFastifyApplication) => void;
  } = {},
) {
  // Vitest's TS transform does not emit constructor metadata. Declare the real
  // controller's ordered DI tokens explicitly; never replace its route methods.
  Reflect.defineMetadata(
    'design:paramtypes',
    dependencies.map((item) => item.provide),
    controller,
  );
  const module = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }])],
    controllers: [controller],
    providers: [
      ...dependencies,
      CsrfGuard,
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      ...(options.globalGuards ?? []).map((guard) => ({
        provide: APP_GUARD,
        useClass: guard,
      })),
    ],
  }).compile();
  const app = module.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
    {
      logger: false,
      ...(options.rawBody ? { rawBody: true } : {}),
    },
  );
  try {
    options.antesDeIniciar?.(app);
    // Same plugin order and security options as main.ts, with a test-only secret.
    await app.register(helmet, {
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    });
    await app.register(cookie, { secret: TEST_JWT_SECRET });
    await app.register(csrf, {
      cookieKey: '_csrf',
      cookieOpts: { path: '/', sameSite: 'lax', secure: false, signed: true },
    });
    app.enableCors({
      origin: [TEST_ORIGIN, 'http://127.0.0.1:5173'],
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      credentials: true,
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-csrf-token',
        'csrf-token',
      ],
    });
    // No ValidationPipe is installed in main.ts: adding one here would test a
    // stricter, invented API. ParseIntPipe on individual routes remains real.
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}

export async function csrfHeaders(app: NestFastifyApplication) {
  const response = await app.inject({
    method: 'GET',
    url: '/login/csrf-token',
  });
  if (response.statusCode !== 200 || !response.json().csrfToken) {
    throw new Error('The real CSRF plugin did not issue a token');
  }
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : [raw];
  return {
    cookie: cookies
      .filter(Boolean)
      .map((value) => value!.split(';')[0])
      .join('; '),
    'x-csrf-token': response.json().csrfToken as string,
  };
}
