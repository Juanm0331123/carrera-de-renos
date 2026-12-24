import assert from 'node:assert/strict';
import { test } from 'node:test';
import { direcciones, tramosDe } from '../red.js';

const RUTAS = [
  { dst: 'default', gateway: '172.20.0.1', dev: 'eth0' },
  { dst: '172.20.0.0/21', dev: 'eth0', prefsrc: '172.20.6.21' },
  { dst: '192.168.10.0/24', gateway: '192.168.50.1', dev: 'eth0' },
  { dst: '192.168.50.0/24', dev: 'eth0', prefsrc: '192.168.50.18' },
];

test('cada dirección se nombra por la red a la que llega', () => {
  assert.deepEqual(tramosDe('172.20.6.21/21', RUTAS), ['172.20']);
  assert.deepEqual(tramosDe('192.168.50.18/24', RUTAS), ['192.168.10', '192.168.50']);
});

test('sin tabla de rutas se nombra por su propia red', () => {
  assert.deepEqual(tramosDe('192.168.50.18/24', []), ['192.168.50']);
});

test('no repite direcciones y pone primero la de salida', async () => {
  const lista = await direcciones(2412);
  assert.equal(new Set(lista.map((r) => r.url)).size, lista.length);
  assert.ok(lista.slice(1).every((r) => !r.principal));
});
