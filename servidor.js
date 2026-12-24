import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { CUANTOS, Carrera, DURACIONES, ErrorDeJuego, PUNTOS, TOPE_BOLETAS } from './carrera.js';
import { qrcode } from './qr.mjs';
import { direcciones, esEstePC, ipsPropias } from './red.js';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));
const PUBLICO = join(RAIZ, 'publico');
const DATOS = process.env.RENOS_DATOS ?? join(RAIZ, 'datos');
const PUERTO = Number(process.env.RENOS_PUERTO ?? process.env.PORT ?? 2414);
// Render da la dirección pública en RENDER_EXTERNAL_URL; RENOS_URL manda si está.
const URL_PUBLICA = process.env.RENOS_URL ?? process.env.RENDER_EXTERNAL_URL;
const EN_LA_NUBE = Boolean(process.env.RENDER);
const CLAVE_HOST = process.env.RENOS_CLAVE_HOST ?? '';
if (EN_LA_NUBE && !CLAVE_HOST) {
  console.error('En internet hace falta RENOS_CLAVE_HOST: sin ella nadie podría manejar la carrera.');
  process.exit(1);
}
if (URL_PUBLICA && !/^https?:\/\/[^/\s]+\/*$/.test(URL_PUBLICA)) {
  console.error('RENOS_URL debe ser solo la dirección pública, por ejemplo https://mi-pc.ejemplo.net');
  process.exit(1);
}
const ARCHIVO = join(DATOS, 'jornada.json');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.png': 'image/png', '.glb': 'model/gltf-binary',
};

const catalogo = { cuantos: CUANTOS, duraciones: DURACIONES, tope: TOPE_BOLETAS, puntos: PUNTOS };
const publicoConectado = new Map();
const hostsConectados = new Set();
const enviar = (res, evento, datos) => res.write(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`);

const PUBLICA = URL_PUBLICA?.replace(/\/+$/, '');
const buscarRedes = async () => {
  // En un servidor de internet las direcciones internas no le sirven a nadie.
  const locales = EN_LA_NUBE ? [] : await direcciones(PUERTO);
  return PUBLICA ? [{ nombre: 'Internet', url: PUBLICA, internet: true }, ...locales] : locales;
};
let redes = await buscarRedes();
const alHost = () => {
  const vista = { ...carrera.vistaHost(), redes };
  for (const res of hostsConectados) enviar(res, 'estado', vista);
};
const carrera = new Carrera({
  rapidez: Number(process.env.RENOS_RAPIDEZ ?? 1),
  alGritar(gritos) { for (const res of [...hostsConectados, ...publicoConectado.keys()]) enviar(res, 'gritos', gritos); },
  alCambiar() {
    alHost();
    for (const [res, id] of publicoConectado) {
      const jugador = carrera.jugadores.get(id);
      if (jugador && jugador.clave === res.clave) {
        enviar(res, 'estado', carrera.vistaJugador(jugador));
      } else {
        publicoConectado.delete(res);
        if (jugador) jugador.conexiones -= 1;
        enviar(res, 'fuera', {});
        res.end();
      }
    }
  },
});

// -- Respaldo en disco -----------------------------------------------------

try {
  carrera.restaurar(JSON.parse(await readFile(ARCHIVO, 'utf8')));
  console.log(`Jornada recuperada: carrera ${carrera.numero}, ${carrera.jugadores.size} personas.`);
} catch (error) {
  if (error.code !== 'ENOENT') console.error('No se pudo leer la jornada guardada; empieza una nueva.', error.message);
  carrera.vaciar();
}
await mkdir(DATOS, { recursive: true });

let pendiente = null;
const escribir = async () => {
  await writeFile(`${ARCHIVO}.nuevo`, JSON.stringify(carrera.aJSON()));
  await rename(`${ARCHIVO}.nuevo`, ARCHIVO);
};
carrera.guardar = () => {
  pendiente ??= setTimeout(() => {
    pendiente = null;
    escribir().catch((error) => console.error('No se pudo guardar la jornada.', error.message));
  }, 250);
};

// -- Acciones --------------------------------------------------------------

const delJugador = {
  elegir: (j, d) => carrera.elegir(j, d),
  animar: (j, d) => carrera.animar(j, d.veces),
  salir: (j) => carrera.quitar(j.id),
};
const delHost = {
  configurar: (d) => carrera.configurar(d),
  pagar: (d) => carrera.pagar(d.id, d.pagado === true, d.boletas),
  correr: () => carrera.correr(),
  cancelar: () => carrera.cancelar(),
  otra: () => carrera.otra(),
  reiniciar: () => carrera.reiniciar(),
  quitar: (d) => carrera.quitar(d.id),
  liberar: (d) => carrera.liberar(d.id),
};

const json = (res, codigo, datos) => {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(datos ?? {}));
};

async function leerCuerpo(req) {
  let texto = '';
  for await (const trozo of req) {
    texto += trozo;
    if (texto.length > 4096) throw new ErrorDeJuego('El mensaje es demasiado largo.');
  }
  try {
    const datos = JSON.parse(texto || '{}');
    if (datos && typeof datos === 'object' && !Array.isArray(datos)) return datos;
  } catch { /* cae al error de abajo */ }
  throw new ErrorDeJuego('El mensaje no se entiende.');
}

// El nombre de la dirección también cuenta, contra páginas ajenas que apunten a este PC.
// Lo que llega por un túnel sale de este mismo PC, pero viene reenviado: nunca es el host.
const esEsteEquipo = (req) => {
  if (['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'cf-connecting-ip'].some((h) => req.headers[h])) return false;
  const nombre = (req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return esEstePC(req.socket.remoteAddress) && (nombre === 'localhost' || ipsPropias().has(nombre));
};

// -- Clave del host --------------------------------------------------------
// Con RENOS_CLAVE_HOST, quien escriba la clave también es host, desde cualquier aparato.
// La sesión vive en memoria: si el servidor se reinicia, se vuelve a escribir la clave.

const COOKIE = 'renos_host';
const sesionesHost = new Set();
const resumen = (texto) => createHash('sha256').update(String(texto)).digest();
const claveCorrecta = (texto) => CLAVE_HOST !== '' && timingSafeEqual(resumen(texto), resumen(CLAVE_HOST));
const leerCookie = (req) => {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [nombre, ...valor] = parte.trim().split('=');
    if (nombre === COOKIE) return valor.join('=');
  }
  return null;
};
const tieneSesion = (req) => CLAVE_HOST !== '' && sesionesHost.has(leerCookie(req));
const esHost = (req) => esEsteEquipo(req) || tieneSesion(req);

const fallos = [];
const MAX_FALLOS = 10;
const VENTANA_FALLOS = 10 * 60 * 1000;
async function entrarHost(req, res) {
  if (req.headers['x-renos'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
  if (!CLAVE_HOST) return json(res, 404, { error: 'Este juego no usa clave de host.' });
  const ahora = Date.now();
  while (fallos.length && ahora - fallos[0] > VENTANA_FALLOS) fallos.shift();
  if (fallos.length >= MAX_FALLOS) return json(res, 429, { error: 'Demasiados intentos. Espera unos minutos.' });
  const datos = await leerCuerpo(req);
  if (!claveCorrecta(datos.clave ?? '')) {
    fallos.push(ahora);
    await new Promise((listo) => setTimeout(listo, 800));
    return json(res, 401, { error: 'Esa no es la clave.' });
  }
  const sesion = randomBytes(24).toString('base64url');
  sesionesHost.add(sesion);
  const segura = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('set-cookie', `${COOKIE}=${sesion}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${segura}`);
  return json(res, 200, {});
}

async function accion(req, res, ruta) {
  if (req.headers['x-renos'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
  const [, zona, nombre] = ruta.split('/');
  const datos = await leerCuerpo(req);
  if (zona === 'host') {
    if (!esHost(req)) return json(res, 403, { error: 'Solo el PC del host puede hacer eso.' });
    if (!Object.hasOwn(delHost, nombre)) return json(res, 404, { error: 'Esa acción no existe.' });
    return json(res, 200, delHost[nombre](datos));
  }
  if (nombre === 'entrar') return json(res, 200, { clave: carrera.entrar(datos.nombre).clave });
  const jugador = carrera.porClave(datos.clave);
  if (!jugador) return json(res, 401, { error: 'Ya no estás en la tribuna. Entra de nuevo.' });
  if (!Object.hasOwn(delJugador, nombre)) return json(res, 404, { error: 'Esa acción no existe.' });
  return json(res, 200, delJugador[nombre](jugador, datos));
}

// -- Canales en vivo -------------------------------------------------------

const abrirCanal = (res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  res.write('retry: 1500\n\n');
};

function canalJugador(req, res, clave) {
  const jugador = carrera.porClave(clave);
  abrirCanal(res);
  if (!jugador) {
    enviar(res, 'fuera', {});
    return res.end();
  }
  res.clave = clave;
  publicoConectado.set(res, jugador.id);
  jugador.conexiones += 1;
  if (jugador.conexiones === 1) carrera.alCambiar();
  else enviar(res, 'estado', carrera.vistaJugador(jugador));
  req.on('close', () => {
    if (!publicoConectado.delete(res)) return;
    jugador.conexiones -= 1;
    if (jugador.conexiones === 0) carrera.alCambiar();
  });
}

async function canalHost(req, res) {
  redes = await buscarRedes();
  abrirCanal(res);
  hostsConectados.add(res);
  enviar(res, 'catalogo', catalogo);
  enviar(res, 'estado', { ...carrera.vistaHost(), redes });
  req.on('close', () => hostsConectados.delete(res));
}

setInterval(() => {
  for (const res of [...hostsConectados, ...publicoConectado.keys()]) res.write(': sigue\n\n');
}, 15000).unref();

// -- Archivos --------------------------------------------------------------

// Lo pesado se comprime una sola vez y queda en memoria.
const comprimidos = new Map();

async function archivo(req, res, ruta, codigo = 200) {
  const destino = normalize(join(PUBLICO, ruta));
  if (!destino.startsWith(PUBLICO + sep)) return json(res, 404, { error: 'No existe.' });
  try {
    let contenido = await readFile(destino);
    const cabeza = {
      'content-type': TIPOS[extname(destino)] ?? 'text/plain; charset=utf-8',
      'cache-control': /\.(woff2|mp3|mp4|glb|png)$/.test(destino) || destino.endsWith('tres.js') ? 'max-age=86400' : 'no-cache',
      'x-content-type-options': 'nosniff',
    };
    if (/\.(js|css|glb)$/.test(destino) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      const guardado = comprimidos.get(destino);
      if (!guardado?.original.equals(contenido)) comprimidos.set(destino, { original: contenido, listo: gzipSync(contenido) });
      contenido = comprimidos.get(destino).listo;
      cabeza['content-encoding'] = 'gzip';
      cabeza.vary = 'accept-encoding';
    }
    res.writeHead(codigo, { ...cabeza, 'content-length': contenido.length });
    res.end(contenido);
  } catch {
    json(res, 404, { error: 'No existe.' });
  }
}

function dibujarQR(res, texto) {
  if (!redes.some((r) => r.url === texto)) return json(res, 404, { error: 'No existe.' });
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const lado = qr.getModuleCount();
  let trazo = '';
  for (let f = 0; f < lado; f++) for (let c = 0; c < lado; c++) if (qr.isDark(f, c)) trazo += `M${c} ${f}h1v1h-1z`;
  res.writeHead(200, { 'content-type': TIPOS['.svg'], 'cache-control': 'no-store' });
  res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"><path fill="#0b1238" d="${trazo}"/></svg>`);
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://renos');
    const ruta = decodeURIComponent(url.pathname);
    if (req.method === 'POST' && ruta === '/entrar-host') return await entrarHost(req, res);
    if (req.method === 'POST') return await accion(req, res, ruta);
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido.' });
    if (ruta === '/') return await archivo(req, res, 'jugador.html');
    if (ruta === '/eventos') return canalJugador(req, res, url.searchParams.get('clave'));
    if (ruta === '/host' || ruta.startsWith('/host/') || ruta === '/qr.svg') {
      if (!esHost(req)) return await archivo(req, res, CLAVE_HOST && ruta === '/host' ? 'entrar-host.html' : 'solo-host.html', 403);
      if (ruta === '/host/eventos') return await canalHost(req, res);
      if (ruta === '/qr.svg') return dibujarQR(res, url.searchParams.get('url'));
      return await archivo(req, res, 'host.html');
    }
    return await archivo(req, res, ruta);
  } catch (error) {
    if (res.headersSent) return res.end();
    if (error instanceof ErrorDeJuego) return json(res, 409, { error: error.message });
    if (error instanceof URIError) return json(res, 400, { error: 'La dirección no se entiende.' });
    console.error(error);
    return json(res, 500, { error: 'Algo falló en el servidor.' });
  }
});

const abrirNavegador = (url) => {
  const [programa, ...datos] = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] }[process.platform] ?? ['xdg-open', url];
  spawn(programa, datos, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

servidor.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `El puerto ${PUERTO} ya está ocupado: ¿el juego ya está abierto?` : error.message);
  process.exit(1);
});
servidor.listen(PUERTO, '0.0.0.0', () => {
  console.log(`Host:      ${EN_LA_NUBE && PUBLICA ? PUBLICA : `http://localhost:${PUERTO}`}/host${CLAVE_HOST ? '   (pide la clave fuera de este PC)' : ''}`);
  for (const r of redes) console.log(`Jugadores: ${r.url}   ${r.nombre}`);
  if (process.argv.includes('--abrir')) abrirNavegador(`http://localhost:${PUERTO}/host`);
});

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    if (pendiente) await escribir().catch(() => {});
    process.exit(0);
  });
}
