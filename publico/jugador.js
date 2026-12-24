import { $, Avance, abrirPista, anunciar, celebrar, dinero, dorsal, el, fogonazo, lista, pedir, plural, sinMovimiento, vestir } from '/comun.js';
import { RENOS } from '/renos.js';
import { Sonido } from '/sonido.js';
import { Transmision } from '/transmision.js';

const memoria = {
  get clave() { return localStorage.getItem('renos-clave'); },
  set clave(v) { v ? localStorage.setItem('renos-clave', v) : localStorage.removeItem('renos-clave'); },
};
// El narrador y la música salen del PC del host; aquí solo suenan los momentos de tu reno.
const sonido = new Sonido({ efectos: localStorage.getItem('renos-efectos') !== 'no', voz: false, musica: false });

let e = null;
let canal = null;
let pista = null;
let avisoHasta = null;
let puesto = null;
let toques = 0;

const accion = (nombre, datos) => pedir(`/api/${nombre}`, { clave: memoria.clave, ...datos });
const intentar = async (nombre, datos) => { try { await accion(nombre, datos); } catch (error) { avisar(error.message); if (e) pintarApuestas(); } };

// El navegador solo deja vibrar después del primer toque.
const vibrar = (ritmo) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ritmo); };

function avisar(texto) {
  clearTimeout(avisoHasta);
  $('#aviso').textContent = texto;
  $('#aviso').hidden = false;
  avisoHasta = setTimeout(() => { $('#aviso').hidden = true; }, 4000);
}

// -- Entrada -----------------------------------------------------------------

function mostrarEntrada(texto = '') {
  canal?.close();
  canal = null;
  e = null;
  memoria.clave = null;
  transmision.parar();
  for (const id of ['juego', 'corte']) $(`#${id}`).hidden = true;
  $('#entrada').hidden = false;
  document.body.dataset.estado = 'entrada';
  $('#error').textContent = texto;
  $('#nombre').value = localStorage.getItem('renos-nombre') ?? '';
  pintarPista();
}

$('#formulario').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const nombre = $('#nombre').value;
  try {
    const { clave } = await pedir('/api/entrar', { nombre });
    memoria.clave = clave;
    localStorage.setItem('renos-nombre', nombre.trim());
    $('#nombre').blur();
    conectar();
  } catch (error) {
    $('#error').textContent = error.message;
    $('#nombre').focus();
  }
});

// -- Celular despierto -------------------------------------------------------
// Sin HTTPS el navegador no deja usar Wake Lock; un video mudo en bucle hace lo mismo.

const video = el('video', { src: '/despierto.mp4', loop: true, playsinline: true, 'aria-hidden': 'true', tabindex: '-1', style: 'position:fixed;width:1px;height:1px;opacity:.01;pointer-events:none' });
document.body.append(video);
const despertar = () => {
  sonido.activar();
  if (e && matchMedia('(pointer: coarse)').matches && video.paused) video.play().catch(() => {});
};
for (const evento of ['pointerup', 'keydown']) addEventListener(evento, despertar, { capture: true });

const pintarSonido = () => $('#sonido').setAttribute('aria-pressed', sonido.activos.efectos);
pintarSonido();
$('#sonido').addEventListener('click', () => {
  sonido.ajustar('efectos', !sonido.activos.efectos);
  localStorage.setItem('renos-efectos', sonido.activos.efectos ? 'si' : 'no');
  pintarSonido();
});

// -- Apuestas ----------------------------------------------------------------

function elegirConFlechas(ev) {
  const salto = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
  if (!salto || ev.target.getAttribute?.('role') !== 'radio') return;
  ev.preventDefault();
  const hermanos = [...ev.target.parentElement.children].filter((b) => !b.disabled);
  hermanos[(hermanos.indexOf(ev.target) + salto + hermanos.length) % hermanos.length].focus();
}
document.addEventListener('keydown', elegirConFlechas);

function pintarApuestas() {
  const { yo } = e;
  const caja = $('#renos');
  if (caja.children.length !== e.cuantos) {
    caja.replaceChildren(...RENOS.slice(0, e.cuantos).map((r, i) => vestir(el('button', { type: 'button', role: 'radio', onclick: () => {
      vibrar(20);
      sonido.adelanta();
      intentar('elegir', { reno: i });
    } }, dorsal(i), el('b', {}, r.nombre), el('small', {})), i)));
  }
  [...caja.children].forEach((b, i) => {
    b.setAttribute('aria-checked', String(yo.reno === i));
    b.tabIndex = yo.reno === i || (yo.reno === null && i === 0) ? 0 : -1;
    const otros = e.apuestas.filter((a) => a.reno === i && a.nombre !== yo.nombre).map((a) => a.nombre);
    const conmigo = yo.reno === i ? ['Tú', ...otros] : otros;
    b.lastChild.textContent = conmigo.length > 2 ? `${conmigo[0]} y ${conmigo.length - 1} más` : conmigo.length ? lista(conmigo) : 'Libre';
  });
  $('#boletas').hidden = !e.valor;
  if (e.valor) {
    $('#cuantas').replaceChildren(...[1, 2, 3].map((n) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(yo.boletas === n), disabled: n < yo.pagadas, onclick: () => { vibrar(15); intentar('elegir', { boletas: n }); } }, String(n))));
    $('#cuesta').textContent = dinero(yo.boletas * e.valor);
  }
  const debe = (yo.boletas - yo.pagadas) * e.valor;
  const nombre = RENOS[yo.reno]?.nombre;
  const estado = $('#estado');
  estado.classList.toggle('listo', yo.reno !== null && yo.entra && !debe);
  estado.textContent = yo.reno === null ? 'Toca el que más te guste. Puedes cambiarlo hasta que cierren las apuestas.'
    : !e.valor ? `Vas con ${nombre}. Falta que el host dé la salida.`
      : !debe ? `Pagaste ${plural(yo.pagadas, 'boleta', 'boletas')}. Vas con ${nombre}.`
        : yo.pagadas ? `Falta pagarle ${dinero(debe)} al host. Si no, corres con ${plural(yo.pagadas, 'boleta', 'boletas')}.`
          : `Págale ${dinero(debe)} al host para que ${nombre} corra por ti.`;
}

// -- La carrera --------------------------------------------------------------

const avance = new Avance($('#avance'));
const ORDINAL = (n) => `${n}.º`;

const transmision = new Transmision({
  alPaso({ real, t, orden, plan }) {
    avance.mover(plan, t);
    if (e.yo.reno === null || !e.yo.corre) return;
    const ahora = orden.indexOf(e.yo.reno) + 1;
    const b = $('#mi-puesto b');
    if (!b) return;
    const texto = real < 0 ? RENOS[e.yo.reno].nombre : t > plan.llegadas[e.yo.reno] ? `Llegó ${ORDINAL(ahora)}` : `Vas ${ORDINAL(ahora)}`;
    if (b.textContent === texto) return;
    b.textContent = texto;
    if (real > 1.5 && puesto && ahora < puesto) {
      b.classList.remove('sube');
      void b.offsetWidth;
      b.classList.add('sube');
      if (ahora === 1) { sonido.adelanta(); vibrar(40); }
    }
    puesto = ahora;
  },
  alSuceso(que, a, b) {
    if (que === 'cuenta') { sonido.cuenta(a); anunciar(String(a)); vibrar(30); }
    if (que === 'arranca') { sonido.cuenta(0); anunciar('¡Ya!', 'ya'); vibrar(120); }
    if (que === 'llega' && b === 1) { fogonazo(); vibrar([60, 60, 120]); }
    if (que === 'llega' && a === e.yo.reno && e.yo.corre) sonido.foto();
  },
});

function pintarCarrera(antes) {
  const { yo } = e;
  const caja = $('#mi-puesto');
  caja.classList.toggle('sin', !yo.corre);
  if (yo.corre) {
    if (caja.dataset.reno !== String(yo.reno) || antes?.estado !== 'carrera') { puesto = null; vestir(caja, yo.reno).replaceChildren(dorsal(yo.reno), el('b', {}, RENOS[yo.reno].nombre)); }
    caja.dataset.reno = yo.reno;
  } else {
    delete caja.dataset.reno;
    caja.removeAttribute('style');
    caja.replaceChildren(e.valor && yo.reno !== null ? 'Esta la miras: faltó el pago' : 'Esta la miras; entras en la siguiente');
  }
  $('#animar').hidden = yo.reno === null;
  $('#camara').hidden = !yo.corre;
  avance.poner(e.cuantos, yo.corre ? yo.reno : null);
  transmision.seguir(e.plan, e.lleva);
}

$('#animar').addEventListener('pointerdown', () => dale());
$('#animar').addEventListener('keydown', (ev) => { if (['Enter', ' '].includes(ev.key) && !ev.repeat) { ev.preventDefault(); dale(); } });
function dale() {
  toques += 1;
  vibrar(12);
  if (sinMovimiento()) return;
  const corazon = el('i', { 'aria-hidden': 'true', style: `--x:${(Math.random() * 9 - 4.5).toFixed(1)}rem;--g:${Math.round(Math.random() * 70 - 35)}deg` });
  $('#animar').append(corazon);
  setTimeout(() => corazon.remove(), 1000);
}
// Los toques se juntan y salen de a pocos: así doce personas animando no llenan la red.
setInterval(() => {
  if (!toques || e?.estado !== 'carrera') { toques = 0; return; }
  accion('animar', { veces: toques }).catch(() => {});
  toques = 0;
}, 350);

$('#camara').addEventListener('click', () => {
  if (!pista) return;
  pista.vista = pista.vista === 'propio' ? 'tele' : 'propio';
  localStorage.setItem('renos-vista', pista.vista);
  pintarCamara();
});
const pintarCamara = () => { $('#camara').textContent = pista?.vista === 'propio' ? 'Ver la transmisión' : 'Seguir a mi reno'; };

// -- Podio -------------------------------------------------------------------

function pintarPodio() {
  const { resultado: r, yo } = e;
  const mio = r.apuestas.find((a) => a.id === yo.id);
  const premio = r.ganadores.find((g) => g.id === yo.id);
  const primero = RENOS[r.orden[0]].nombre;
  const llego = mio && r.orden.indexOf(mio.reno) + 1;
  $('#t-podio').textContent = !mio ? `Ganó ${primero}` : llego === 1 ? `¡Ganó ${primero}, el tuyo!` : `${RENOS[mio.reno].nombre} llegó ${ORDINAL(llego)}`;
  $('#mi-premio').textContent = premio?.premio ? `Ganas ${dinero(premio.premio)}` : mio?.puntos ? `+${plural(mio.puntos, 'punto', 'puntos')}` : '';
  const quienes = lista(r.ganadores.map((g) => g.nombre));
  const detalle = [];
  if (r.premiado !== r.orden[0] && r.pozo) detalle.push(`Nadie iba con ${primero}: el pozo es para ${RENOS[r.premiado].nombre}, el mejor con boletas.`);
  else if (mio && llego > 1) detalle.push(`Ganó ${primero}.`);
  if (r.pozo && !premio) detalle.push(`${quienes} ${r.ganadores.length > 1 ? 'se reparten' : 'se lleva'} ${dinero(r.pozo)}.`);
  if (premio?.premio && mio.puntos) detalle.push(`Y sumas ${plural(mio.puntos, 'punto', 'puntos')}.`);
  $('#resumen').textContent = detalle.join(' ');
  const conPlata = e.posiciones.some((j) => j.ganado);
  $('#jornada').replaceChildren(...e.posiciones.map((j) => el('li', { clase: j.id === yo.id ? 'yo' : '' }, el('span', { clase: 'n' }, String(j.puesto)), el('span', { clase: 'quien' }, j.nombre), el('small', {}, plural(j.puntos, 'punto', 'puntos')), conPlata && el('b', {}, j.ganado ? dinero(j.ganado) : ''))));
}

// -- Todo junto --------------------------------------------------------------

function pintar(antes) {
  const { yo } = e;
  document.body.dataset.estado = e.estado;
  $('#entrada').hidden = true;
  $('#juego').hidden = false;
  $('#corte').hidden = true;
  $('#yo').textContent = yo.nombre;
  $('#numero').textContent = `Carrera ${e.numero}`;
  for (const id of ['apuestas', 'carrera', 'podio']) $(`#${id}`).hidden = e.estado !== id;
  if (e.estado === 'apuestas') pintarApuestas();
  if (e.estado === 'carrera') pintarCarrera(antes);
  else transmision.parar();
  if (e.estado === 'podio') pintarPodio();
  pintarPista();
}

function pintarPista() {
  document.body.classList.toggle('sin-3d', pista === null);
  $('#avance').classList.toggle('carriles', pista === null);
  if (!pista) return;
  pista.preparar(e?.cuantos ?? 8, (e?.duracion ?? 45) * 15);
  const ancho = innerWidth >= 860 || innerHeight <= 480;
  const tapa = (s) => { const r = $(s).getBoundingClientRect(); return ancho ? { izq: 0, der: innerWidth - r.left, arr: 40, aba: 0 } : { izq: 0, der: 0, arr: 48, aba: innerHeight - r.top }; };
  pista.propio = e && e.yo.reno !== null && (e.estado !== 'carrera' || e.yo.corre) ? e.yo.reno : null;
  if (!e) { pista.margen = tapa('#formulario'); if (!ancho) pista.margen.arr = $('#entrada h1').getBoundingClientRect().bottom - 30; pista.sala(); } else if (e.estado === 'apuestas') { pista.margen = tapa('#apuestas'); pista.sala(); } else if (e.estado === 'carrera') {
    pista.margen = { izq: 0, der: 0, arr: ancho ? 60 : 130, aba: ancho ? 0 : 150 };
    pista.correr(transmision.plan, transmision.inicio);
  } else { pista.margen = tapa('#podio'); pista.podio(e.resultado.orden); }
  pintarCamara();
}
addEventListener('resize', () => pintarPista());

function novedades(antes) {
  if (!antes) return;
  if (e.yo.pagadas > antes.yo.pagadas) { sonido.caja(); vibrar([40, 50, 40]); }
  if (e.estado === antes.estado) return;
  if (e.estado === 'carrera') { sonido.clarin(); vibrar(80); }
  if (e.estado === 'podio') {
    const gano = e.resultado.ganadores.some((g) => g.id === e.yo.id);
    if (gano) { celebrar(200); sonido.fanfarria(); vibrar([100, 80, 100, 80, 300]); }
  }
}

// -- Conexión ----------------------------------------------------------------

function conectar() {
  canal?.close();
  canal = new EventSource(`/eventos?clave=${encodeURIComponent(memoria.clave)}`);
  canal.addEventListener('estado', (ev) => {
    const antes = e;
    e = JSON.parse(ev.data);
    pintar(antes);
    novedades(antes);
  });
  canal.addEventListener('gritos', (ev) => { JSON.parse(ev.data).forEach((n, i) => { if (n) pista?.animar(i, n); }); });
  canal.addEventListener('fuera', () => mostrarEntrada('El host reinició la jornada o te pasaste a otro aparato. Entra de nuevo.'));
  canal.addEventListener('error', () => {
    if (e) $('#corte').hidden = false;
    if (canal?.readyState === EventSource.CLOSED) setTimeout(() => { if (memoria.clave && canal?.readyState === EventSource.CLOSED) conectar(); }, 2000);
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (memoria.clave) conectar();
  despertar();
});

if (memoria.clave) conectar();
else mostrarEntrada();

// Un celular dibuja menos detalle desde el principio; si aun así no alcanza, baja solo.
abrirPista($('#pista'), {
  nivel: matchMedia('(pointer: coarse)').matches ? 2 : 3,
  alRendirse: () => { pista = null; $('#pista').classList.remove('lista'); pintarPista(); },
}).then((p) => {
  pista = p;
  if (p) p.vista = localStorage.getItem('renos-vista') ?? 'propio';
  if (e) pintar(e);
  else pintarPista();
  if (!p) return;
  p.andar();
  p.lienzo.classList.add('lista');
});
