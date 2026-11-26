import test from 'node:test';
import assert from 'node:assert/strict';
import { datosEmpresaDocumento } from './pedidoFormato.js';

test('normaliza los cuatro datos empresariales obligatorios del PDF', () => {
  assert.deepEqual(datosEmpresaDocumento({
    nombre_comercial: 'Ferretería Central',
    razon_social: 'Ferretería Central SAS',
    nit: '900123456-7',
    direccion: 'Carrera 7 # 10-20',
    ciudad: 'Pereira',
    departamento: 'Risaralda',
  }), {
    nombreComercial: 'Ferretería Central',
    razonSocial: 'Ferretería Central SAS',
    nit: '900123456-7',
    direccion: 'Carrera 7 # 10-20, Pereira, Risaralda',
  });
});

test('acepta el nombre resumido disponible en la sesión', () => {
  assert.equal(datosEmpresaDocumento({ nombre: 'Empresa de Sesión' }).nombreComercial, 'Empresa de Sesión');
});

test('usa marcadores seguros cuando faltan datos de empresa', () => {
  assert.deepEqual(datosEmpresaDocumento(), {
    nombreComercial: 'Empresa',
    razonSocial: '—',
    nit: '—',
    direccion: '—',
  });
});
