import { describe, beforeEach, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { CsrfGuard } from './csrf.guard.js';

interface HttpStub {
  getRequest: ReturnType<typeof vi.fn>;
  getResponse: ReturnType<typeof vi.fn>;
}

function crearContexto(req: any, res: any = {}): { context: ExecutionContext; http: HttpStub } {
  const http: HttpStub = {
    getRequest: vi.fn(() => req),
    getResponse: vi.fn(() => res),
  };
  const context = { switchToHttp: () => http } as unknown as ExecutionContext;
  return { context, http };
}

describe('CsrfGuard', () => {
  let guard: CsrfGuard;

  beforeEach(() => {
    vi.resetAllMocks();
    guard = new CsrfGuard();
  });

  it.each(['GET', 'HEAD', 'OPTIONS', 'get', 'head', 'options'])(
    'permite el método seguro %s sin invocar la protección CSRF',
    async (method) => {
      const csrfProtection = vi.fn();
      const { context } = crearContexto({ method, server: { csrfProtection } });

      const resultado = await guard.canActivate(context);

      expect(resultado).toBe(true);
      expect(csrfProtection).not.toHaveBeenCalled();
    },
  );

  it('permite métodos mutables cuando el servidor no expone csrfProtection', async () => {
    const { context } = crearContexto({ method: 'POST', server: {} });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('permite la petición cuando csrfProtection invoca el callback sin error', async () => {
    const csrfProtection = vi.fn((_req: any, _res: any, cb: (err?: any) => void) => cb());
    const { context } = crearContexto({ method: 'POST', server: { csrfProtection } });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(csrfProtection).toHaveBeenCalledTimes(1);
  });

  it('rechaza con ForbiddenException y código FST_CSRF_INVALID_TOKEN ante error de token', async () => {
    const csrfProtection = vi.fn((_req: any, _res: any, cb: (err?: any) => void) =>
      cb(new Error('invalid csrf token')),
    );
    const { context } = crearContexto({ method: 'DELETE', server: { csrfProtection } });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);

    let error: ForbiddenException | undefined;
    try {
      await guard.canActivate(context);
    } catch (e) {
      error = e as ForbiddenException;
    }
    expect(error?.getStatus()).toBe(403);
    expect(error?.getResponse()).toEqual({
      error: 'Token CSRF inválido o ausente',
      code: 'FST_CSRF_INVALID_TOKEN',
      message: 'invalid csrf token',
    });
  });

  it('usa el mensaje por defecto cuando el error no trae message', async () => {
    const csrfProtection = vi.fn((_req: any, _res: any, cb: (err?: any) => void) => cb({}));
    const { context } = crearContexto({ method: 'PUT', server: { csrfProtection } });

    let error: ForbiddenException | undefined;
    try {
      await guard.canActivate(context);
    } catch (e) {
      error = e as ForbiddenException;
    }

    expect(error?.getResponse()).toEqual({
      error: 'Token CSRF inválido o ausente',
      code: 'FST_CSRF_INVALID_TOKEN',
      message: 'Petición rechazada por protección CSRF',
    });
  });
});
