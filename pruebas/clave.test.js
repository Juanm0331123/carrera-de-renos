import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SERVIDOR = fileURLToPath(new URL('../servidor.js', import.meta.url));
const PUERTO = 24120 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PUERTO}`;
// Como llega una petición a través del proxy de un servidor en internet.
const DE_AFUERA = { 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https' };
let proceso;
let datos;

const arrancar = (env) => new Promise((listo, falla) => {
  const hijo = spawn(process.execPath, [SERVIDOR], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let salida = '';
  hijo.stdout.on('data', (t) => { salida += t; if (salida.includes('Host:')) listo(hijo); });
  hijo.stderr.on('data', (t) => { salida += t; });
  hijo.on('exit', (codigo) => falla(new Error(`El servidor salió con ${codigo}: ${salida}`)));
});

before(async () => {
  datos = await mkdtemp(join(tmpdir(), 'renos-'));
  proceso = await arrancar({ RENOS_PUERTO: String(PUERTO), RENOS_DATOS: datos, RENOS_CLAVE_HOST: 'turrón 2026' });
});
after(async () => {
  proceso?.kill();
  await rm(datos, { recursive: true, force: true });
});

const entrar = (clave) => fetch(`${BASE}/entrar-host`, {
  method: 'POST', headers: { ...DE_AFUERA, 'content-type': 'application/json', 'x-renos': '1' }, body: JSON.stringify({ clave }),
});

test('desde afuera y sin clave, /host pide la clave y las acciones se niegan', async () => {
  const pagina = await fetch(`${BASE}/host`, { headers: DE_AFUERA });
  assert.equal(pagina.status, 403);
  assert.match(await pagina.text(), /Clave del host/);
  const accion = await fetch(`${BASE}/host/correr`, { method: 'POST', headers: { ...DE_AFUERA, 'x-renos': '1' }, body: '{}' });
  assert.equal(accion.status, 403);
});

test('una clave equivocada no da sesión', async () => {
  const respuesta = await entrar('polvorosa');
  assert.equal(respuesta.status, 401);
  assert.equal(respuesta.headers.get('set-cookie'), null);
});

test('con la clave correcta se maneja la carrera desde cualquier aparato', async () => {
  const respuesta = await entrar('turrón 2026');
  assert.equal(respuesta.status, 200);
  const cookie = respuesta.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Secure/);
  const sesion = cookie.split(';')[0];
  const pagina = await fetch(`${BASE}/host`, { headers: { ...DE_AFUERA, cookie: sesion } });
  assert.equal(pagina.status, 200);
  assert.match(await pagina.text(), /id="pista"/);
  const accion = await fetch(`${BASE}/host/configurar`, {
    method: 'POST', headers: { ...DE_AFUERA, cookie: sesion, 'content-type': 'application/json', 'x-renos': '1' }, body: '{}',
  });
  assert.notEqual(accion.status, 403);
});

test('una sesión inventada no sirve', async () => {
  const pagina = await fetch(`${BASE}/host`, { headers: { ...DE_AFUERA, cookie: 'renos_host=inventada' } });
  assert.equal(pagina.status, 403);
});

test('los jugadores siguen entrando sin clave', async () => {
  const respuesta = await fetch(`${BASE}/api/entrar`, {
    method: 'POST', headers: { ...DE_AFUERA, 'content-type': 'application/json', 'x-renos': '1' }, body: JSON.stringify({ nombre: 'Tía Rosa' }),
  });
  assert.equal(respuesta.status, 200);
  assert.ok((await respuesta.json()).clave);
});
