import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { SinLicencia } from '../decorators/sin-licencia.decorator.js';
import { LicenciaGuard } from './licencia.guard.js';
import { PlataformaGuard } from './plataforma.guard.js';

class Libre {}
SinLicencia()(Libre);
class Protegida {}

const contexto = (req: unknown, clase: any = Protegida) =>
  ({ switchToHttp: () => ({ getRequest: () => req }), getHandler: () => () => null, getClass: () => clase }) as any;
const guardia = (estado: () => Promise<unknown>) => new LicenciaGuard(new Reflector(), { estado: vi.fn(estado) } as any);
const conSesion = { user: { empresa_id: 7 } };

describe('LicenciaGuard', () => {
  it('bloquea con 402 la licencia vencida', async () => {
    await expect(guardia(async () => ({ activa: false })).canActivate(contexto(conSesion))).rejects.toMatchObject({ status: 402 });
  });

  it('deja pasar la vigente, las rutas sin sesión y las de renovación', async () => {
    await expect(guardia(async () => ({ activa: true })).canActivate(contexto(conSesion))).resolves.toBe(true);
    await expect(guardia(async () => ({ activa: false })).canActivate(contexto({}))).resolves.toBe(true);
    await expect(guardia(async () => ({ activa: false })).canActivate(contexto(conSesion, Libre))).resolves.toBe(true);
  });

  it('un fallo al leer la licencia no tumba la tienda', async () => {
    const falla = guardia(async () => { throw new Error('sin base'); });
    await expect(falla.canActivate(contexto(conSesion))).resolves.toBe(true);
  });
});

describe('PlataformaGuard', () => {
  const clave = 'x'.repeat(40);
  const pedir = (enviada?: string) => contexto({ headers: { 'x-plataforma-clave': enviada } });

  it('solo abre con la clave exacta y no existe si no hay clave configurada', () => {
    vi.stubEnv('PLATAFORMA_CLAVE', '');
    expect(() => new PlataformaGuard().canActivate(pedir(clave))).toThrow('Not Found');
    vi.stubEnv('PLATAFORMA_CLAVE', clave);
    expect(() => new PlataformaGuard().canActivate(pedir('otra'))).toThrow('Unauthorized');
    expect(() => new PlataformaGuard().canActivate(pedir())).toThrow();
    expect(new PlataformaGuard().canActivate(pedir(clave))).toBe(true);
    vi.unstubAllEnvs();
  });
});
