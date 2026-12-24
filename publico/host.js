import { $, $$, Avance, abrirPista, anunciar, celebrar, dinero, dorsal, el, fogonazo, lista, pedir, plural, vestir } from '/comun.js';
import { PRESENTACION } from '/plan.js';
import { RENOS } from '/renos.js';
import { Sonido } from '/sonido.js';
import { Narrador, Transmision } from '/transmision.js';

const sonido = new Sonido(JSON.parse(localStorage.getItem('renos-sonido') ?? '{}'));
let catalogo = null;
let e = null;
let red = null;
let pista = null;
let bandaHasta = null;
let subtituloHasta = null;

function mostrarBanda(texto) {
  clearTimeout(bandaHasta);
  $('#banda').textContent = texto;
  $('#banda').hidden = false;
  bandaHasta = setTimeout(() => { $('#banda').hidden = true; }, 4500);
}
const mandar = async (accion, datos) => {
  try { return await pedir(`/host/${accion}`, datos); } catch (error) { mostrarBanda(error.message); return null; }
};

// -- Sonido ------------------------------------------------------------------

for (const boton of $$('[data-ajuste]')) {
  const cual = boton.dataset.ajuste;
  boton.setAttribute('aria-pressed', sonido.activos[cual]);
  boton.addEventListener('click', () => {
    sonido.ajustar(cual, !sonido.activos[cual]);
    boton.setAttribute('aria-pressed', sonido.activos[cual]);
    localStorage.setItem('renos-sonido', JSON.stringify(sonido.activos));
  });
}
for (const evento of ['pointerdown', 'keydown']) addEventListener(evento, () => sonido.activar(), { capture: true });
addEventListener('click', () => { if (e?.estado === 'apuestas') sonido.decir('hola', .3); }, { once: true });

const narrador = new Narrador((clave, texto) => {
  sonido.decir(clave);
  clearTimeout(subtituloHasta);
  $('#subtitulo').textContent = texto;
  subtituloHasta = setTimeout(() => { $('#subtitulo').textContent = ''; }, 1200 + texto.length * 62);
});

// -- Transmisión -------------------------------------------------------------

const avance = new Avance($('#avance'));
const filas = [];
let animo = 0;

// Solo se rehace si cambian los renos o su gente: si alguien entra a mirar, el tablero no parpadea.
function armarPosiciones() {
  const n = e.cuantos;
  const clave = `${e.plan.semilla} ${JSON.stringify(e.apuestas)}`;
  if (clave === $('#posiciones').dataset.clave) return;
  $('#posiciones').dataset.clave = clave;
  $('#posiciones').style.setProperty('--n', n);
  filas.length = 0;
  for (let i = 0; i < n; i++) {
    const van = e.apuestas.filter((a) => a.reno === i).map((a) => a.nombre);
    filas.push(vestir(el('li', {}, el('span', { clase: 'puesto' }), dorsal(i), el('span', { clase: 'nombre' }, el('b', {}, RENOS[i].nombre), van.length > 0 && el('small', {}, lista(van)))), i));
    filas[i].style.setProperty('--p', i);
  }
  $('#posiciones').replaceChildren(...filas);
}

function ponerCartel(i) {
  const caja = $('#cartel');
  if (caja.dataset.reno === String(i)) return;
  caja.dataset.reno = i;
  if (i === '') { caja.replaceChildren(); return; }
  const van = e.apuestas.filter((a) => a.reno === i).map((a) => a.nombre);
  vestir(caja, i).replaceChildren(dorsal(i), el('strong', {}, RENOS[i].nombre), el('span', {}, van.length ? `Va con ${lista(van)}` : 'Corre sin boletas'));
  caja.classList.remove('cambia');
  void caja.offsetWidth;
  caja.classList.add('cambia');
}

const transmision = new Transmision({
  alPaso(ahora) {
    const { real, t, orden, plan } = ahora;
    $('#carrera').classList.toggle('antes', real < 0);
    if (real < -3.6) ponerCartel(pista?.presenta ?? Math.min(e.cuantos - 1, Math.max(0, Math.floor(((real + PRESENTACION) / (PRESENTACION - 3.6)) * e.cuantos))));
    else ponerCartel('');
    if (real < 0) return;
    orden.forEach((reno, i) => {
      filas[reno].style.setProperty('--p', i);
      filas[reno].firstChild.textContent = i + 1;
      filas[reno].classList.toggle('punta', i === 0);
    });
    avance.mover(plan, t);
    animo = Math.max(0, animo - .03);
    sonido.tribuna((t < plan.duracion - 6 ? .14 : .3) + (t > plan.duracion ? .16 : 0) + Math.min(.3, animo * .3));
    if (t < plan.duracion - 1 && !pista) sonido.casco((Math.random() - .5) * .8, .7);
    narrador.paso(ahora);
  },
  alSuceso(que, a, b) {
    if (que === 'presenta') { sonido.clarin(); setTimeout(() => sonido.pito(), 2600); }
    if (que === 'cuenta') { sonido.cuenta(a); anunciar(String(a)); }
    if (que === 'arranca') { sonido.cuenta(0); anunciar('¡Ya!', 'ya'); sonido.ambiente('carrera'); }
    if (que === 'puntero') sonido.adelanta();
    if (que === 'recta') sonido.ambiente('final');
    if (que === 'lenta') { sonido.ambiente('silencio'); sonido.lenta(2.6); }
    if (que === 'llega' && b === 1) { sonido.foto(); fogonazo(); sonido.tribuna(.7); }
    narrador.suceso(que, a, b, transmision.plan);
  },
});

// -- Opciones ----------------------------------------------------------------

function opciones(caja, valores, alElegir) {
  caja.replaceChildren(...valores.map(([valor, texto]) =>
    el('button', { type: 'button', role: 'radio', 'data-valor': String(valor), onclick: () => alElegir(valor) }, texto)));
}
function elegir(caja, valor) {
  for (const b of caja.children) {
    const si = b.dataset.valor === String(valor);
    b.setAttribute('aria-checked', si);
    b.tabIndex = si ? 0 : -1;
  }
}
document.addEventListener('keydown', (ev) => {
  const salto = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
  if (!salto || ev.target.getAttribute?.('role') !== 'radio') return;
  ev.preventDefault();
  const hermanos = [...ev.target.parentElement.children];
  const otro = hermanos[(hermanos.indexOf(ev.target) + salto + hermanos.length) % hermanos.length];
  otro.focus();
  otro.click();
});

function prepararOpciones() {
  opciones($('#cuantos'), catalogo.cuantos.map((n) => [n, String(n)]), (cuantos) => mandar('configurar', { cuantos }));
  opciones($('#duracion'), catalogo.duraciones.map((s) => [s, `${s} s`]), (duracion) => mandar('configurar', { duracion }));
}
$('#valor').addEventListener('change', async () => {
  const valor = Number($('#valor').value.replace(/\D/g, '') || 0);
  if (!await mandar('configurar', { valor })) $('#valor').value = e.valor ? dinero(e.valor) : '';
});
$('#valor').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') $('#valor').blur(); });
$('#valor').addEventListener('focus', () => $('#valor').select());

// -- Entrada -----------------------------------------------------------------

const sinHttp = (r) => r.url.replace(/^https?:\/\//, '');

function ayudaRed(r, varias) {
  if (r.internet) return 'Sirve desde cualquier lugar: apunta la cámara al código o abre la dirección.';
  if (r.wifi) return `Conéctate al ${r.nombre} y apunta la cámara al código.`;
  if (varias) return 'Apunta la cámara al código. Si no carga, prueba con la otra dirección.';
  return 'Conéctate a la misma red de este PC y apunta la cámara al código, o escribe la dirección en el navegador.';
}

function mensajeParaElChat() {
  const internet = e.redes.find((r) => r.internet);
  const cable = e.redes.filter((r) => !r.wifi && !r.internet);
  const wifi = e.redes.find((r) => r.wifi);
  return [
    'Se viene la carrera de renos: abre el enlace en tu celular o en tu computador y escoge el tuyo.',
    internet && `Desde cualquier lugar: ${internet.url}`,
    ...cable.map((r, i) => `${i ? 'Si no carga, abre este' : 'Enlace'}: ${r.url}`),
    wifi && `${cable.length ? 'Si ninguno carga, conéctate' : 'Conéctate'} al ${wifi.nombre} y abre: ${wifi.url}`,
  ].filter(Boolean).join('\n');
}

function pintarRedes() {
  red = e.redes.find((r) => r.url === red?.url) ?? e.redes[0];
  $('#qr').hidden = $('#copiar').hidden = !red;
  if (!red) {
    $('#ayuda-red').textContent = 'Este PC no está conectado a ninguna red. Conéctalo y recarga la página.';
    return;
  }
  const fuente = `/qr.svg?url=${encodeURIComponent(red.url)}`;
  if ($('#qr').getAttribute('src') !== fuente) $('#qr').src = fuente;
  const varias = e.redes.length > 1;
  $('#direccion').hidden = varias;
  $('#direccion').textContent = sinHttp(red);
  $('#ayuda-red').textContent = ayudaRed(red, varias);
  $('#redes').hidden = !varias;
  $('#redes').replaceChildren(...(varias ? e.redes : []).map((r) =>
    el('button', { type: 'button', 'aria-pressed': String(r === red), onclick: () => { red = r; pintarRedes(); } },
      el('span', {}, r.nombre), el('strong', {}, sinHttp(r)))));
}

$('#copiar').addEventListener('click', async () => {
  const texto = mensajeParaElChat();
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const caja = el('textarea', { style: 'position:fixed;opacity:0' });
    caja.value = texto;
    document.body.append(caja);
    caja.select();
    document.execCommand('copy');
    caja.remove();
  }
  $('#copiar').textContent = 'Copiado: pégalo en el chat';
  setTimeout(() => { $('#copiar').textContent = 'Copiar enlaces para el chat'; }, 2500);
});

// -- Personas y pagos --------------------------------------------------------
// Cada persona conserva su nodo: si alguien cambia mientras el host hace clic, el clic no se pierde.

const sillas = new Map();

function silla(id) {
  const nombre = el('span');
  const nota = el('small');
  const pago = el('input', { type: 'checkbox' });
  const persona = el('button', { clase: 'persona', type: 'button', onclick: () => abrirPersona(s.j) }, nombre, nota);
  const cobro = el('label', { clase: 'pago' }, pago, 'Pagó');
  const s = { li: el('li', {}, el('i', { clase: 'sin' }), persona, cobro), persona, nombre, nota, pago, cobro };
  pago.addEventListener('change', async () => {
    if (!await mandar('pagar', { id, pagado: pago.checked, boletas: s.j.boletas })) pintarSilla(s);
  });
  return s;
}

function pintarSilla(s) {
  const { j } = s;
  const sin = j.reno === null;
  const cuenta = e.valor ? `${plural(j.boletas, 'boleta', 'boletas')}, ${dinero(j.boletas * e.valor)}` : '';
  const debe = j.pagadas && j.pagadas < j.boletas;
  if (s.reno !== j.reno) { s.reno = j.reno; s.li.firstChild.replaceWith(sin ? el('i', { clase: 'sin' }) : dorsal(j.reno)); }
  s.nombre.textContent = j.nombre;
  s.nota.textContent = j.liberado ? 'Esperando otro aparato'
    : sin ? (j.conectado ? 'Escogiendo reno' : 'Sin conexión') : [RENOS[j.reno].nombre, debe ? `debe ${dinero((j.boletas - j.pagadas) * e.valor)}` : cuenta].filter(Boolean).join(', ');
  s.persona.classList.toggle('ausente', !j.conectado);
  s.persona.title = j.conectado ? '' : 'Sin conexión';
  s.cobro.hidden = !e.valor;
  s.pago.disabled = sin && !j.pagadas;
  s.pago.checked = j.pagadas > 0 && !debe;
  s.pago.indeterminate = Boolean(debe);
  s.pago.setAttribute('aria-label', `${j.nombre} pagó`);
}

function pintarApuestas(antes) {
  pintarRedes();
  const total = e.jugadores.length;
  $('#t-gente').textContent = total ? plural(total, 'persona en la tribuna', 'personas en la tribuna') : 'Todavía no entra nadie';
  const vigentes = new Set(e.jugadores.map((j) => j.id));
  for (const [id, s] of sillas) if (!vigentes.has(id)) { s.li.remove(); sillas.delete(id); }
  for (const j of e.jugadores) {
    if (!sillas.has(j.id)) { sillas.set(j.id, silla(j.id)); $('#gente').append(sillas.get(j.id).li); }
    const s = sillas.get(j.id);
    s.j = j;
    pintarSilla(s);
  }
  $('#renos').dataset.n = e.cuantos;
  $('#renos').replaceChildren(...RENOS.slice(0, e.cuantos).map((r, i) => {
    const van = e.jugadores.filter((j) => j.reno === i).map((j) => j.nombre);
    const eran = antes?.jugadores.filter((j) => j.reno === i).length ?? van.length;
    return vestir(el('li', { clase: van.length > eran ? 'nuevo' : '' }, dorsal(i), el('strong', {}, r.nombre), el('span', { clase: 'quienes' }, van.length ? lista(van) : 'Libre')), i);
  }));

  elegir($('#cuantos'), e.cuantos);
  elegir($('#duracion'), e.duracion);
  const pedidas = e.jugadores.filter((j) => j.reno !== null).reduce((n, j) => n + j.boletas, 0);
  $('#valor').disabled = e.recaudadas > 0;
  $('#valor').title = e.recaudadas ? 'Ya hay pagos marcados con este valor' : '';
  if (document.activeElement !== $('#valor')) $('#valor').value = e.valor ? dinero(e.valor) : '';
  $('#cuentas').hidden = !e.valor;
  $('#c-boletas').textContent = `${e.recaudadas} de ${pedidas}`;
  $('#c-falta').textContent = dinero((pedidas - e.recaudadas) * e.valor);
  $('#c-pozo').textContent = dinero(e.pozo);
  const van = e.jugadores.filter((j) => j.entra).length;
  $('#correr').disabled = !van;
  $('#correr').textContent = van ? '¡Que corran!' : e.valor && pedidas ? 'Falta marcar un pago' : 'Falta que escojan reno';
}

// -- Podio -------------------------------------------------------------------

function pintarPodio() {
  const r = e.resultado;
  const nombre = RENOS[r.orden[0]].nombre;
  $('#t-podio').textContent = `¡Ganó ${nombre}!`;
  $('#llegada').replaceChildren(...r.orden.map((i, k) => el('li', {}, el('span', { clase: 'n' }, String(k + 1)), dorsal(i), el('span', {}, RENOS[i].nombre), el('small', {}, plural(catalogo.puntos[k], 'punto', 'puntos')))));
  const puesto = r.orden.indexOf(r.premiado) + 1;
  const varios = r.ganadores.length > 1;
  $('#t-ganadores').textContent = r.pozo ? (varios ? `Se reparten ${dinero(r.pozo)}` : `Se lleva ${dinero(r.pozo)}`) : puesto > 1 ? 'El mejor puesto' : varios ? 'Le atinaron' : 'Le atinó';
  $('#porque').textContent = puesto > 1 ? `Nadie iba con ${nombre}. ${RENOS[r.premiado].nombre} llegó ${puesto}.º${r.pozo ? ' y es el mejor reno con boletas' : ''}.` : '';
  $('#ganadores').replaceChildren(...r.ganadores.map((g) => el('li', {}, el('span', {}, r.pozo && varios && g.boletas > 1 ? `${g.nombre} (${g.boletas} boletas)` : g.nombre), r.pozo > 0 && varios && el('b', {}, dinero(g.premio)))));
  const conPlata = e.posiciones.some((j) => j.ganado);
  $('#jornada').replaceChildren(...e.posiciones.map((j) => el('li', {}, el('span', { clase: 'n' }, String(j.puesto)), el('span', { clase: 'quien' }, j.nombre), el('small', {}, plural(j.puntos, 'punto', 'puntos')), conPlata && el('b', {}, j.ganado ? dinero(j.ganado) : ''))));
}
// -- Todo junto --------------------------------------------------------------

function pintar(antes) {
  document.body.dataset.estado = e.estado;
  $('#numero').textContent = `Carrera ${e.numero}`;
  for (const id of ['apuestas', 'carrera', 'podio']) $(`#${id}`).hidden = e.estado !== id;
  $('#cancelar').hidden = e.estado !== 'carrera';
  if (e.estado === 'apuestas') pintarApuestas(antes);
  if (e.estado === 'carrera') {
    $('#pozo-tele').hidden = !e.valor;
    $('#pozo-tele').textContent = `Pozo ${dinero(e.pozo)}`;
    if (antes?.estado !== 'carrera') { narrador.nuevo(); $('#subtitulo').textContent = ''; ponerCartel(''); }
    armarPosiciones();
    avance.poner(e.cuantos);
    transmision.seguir(e.plan, e.lleva);
  } else transmision.parar();
  if (e.estado === 'podio') pintarPodio();
  pintarPista();
}

function pintarPista() {
  $('#carrera').classList.toggle('sin-3d', pista === null);
  $('#avance').classList.toggle('carriles', pista === null);
  if (!pista || !e) return;
  pista.preparar(e.cuantos, e.duracion * 15);
  const caja = (s) => $(s).getBoundingClientRect();
  if (e.estado === 'apuestas') {
    pista.margen = { izq: caja('.columna').right, der: innerWidth - caja('.caja').left, arr: caja('.cabeza').height, aba: innerHeight - caja('#renos').top };
    pista.sala();
  } else if (e.estado === 'carrera') {
    pista.margen = { izq: innerWidth * .1, der: 0, arr: 0, aba: innerHeight * .08 };
    pista.correr(transmision.plan, transmision.inicio);
  } else {
    pista.margen = { izq: innerWidth * .2, der: innerWidth * .22, arr: innerHeight * .12, aba: innerHeight * .1 };
    pista.podio(e.resultado.orden);
  }
}
addEventListener('resize', () => pintarPista());

function novedades(antes) {
  const modo = { apuestas: 'sala', podio: 'sala' }[e.estado];
  if (modo) sonido.ambiente(modo);
  if (!antes) return;
  if (e.estado === 'apuestas') {
    if (e.jugadores.length > antes.jugadores.length) sonido.entra();
    if (e.recaudadas > antes.recaudadas && antes.estado === 'apuestas') sonido.caja();
  }
  if (e.estado === antes.estado) return;
  if (e.estado === 'carrera') sonido.ambiente('silencio');
  if (e.estado === 'podio') {
    sonido.tribuna(.34);
    setTimeout(() => sonido.tribuna(0), 7000);
    sonido.fanfarria();
    celebrar(260);
    if (e.resultado.pozo) sonido.decir(e.resultado.ganadores.length > 1 ? 'reparte' : 'premio', 2.2);
  }
  if (e.estado === 'apuestas') {
    sonido.tribuna(0);
    if (antes.estado === 'podio') sonido.decir('otra', .3);
  }
}

// -- Botones -----------------------------------------------------------------

function preguntar({ titulo, texto, botones }) {
  const caja = $('#dialogo');
  $('#dialogo-cuerpo').replaceChildren(el('h2', {}, titulo), el('p', {}, texto),
    el('div', { clase: 'dialogo-botones' }, botones.map(([valor, t, clase = '']) => el('button', { clase: `boton ${clase}`, value: valor }, t))));
  caja.returnValue = '';
  caja.showModal();
  return new Promise((listo) => caja.addEventListener('close', () => listo(caja.returnValue), { once: true }));
}

async function abrirPersona(j) {
  const que = await preguntar({
    titulo: j.nombre, texto: `Para seguir en otro aparato con el mismo reno y los mismos puntos, pásalo y entra allá con el nombre ${j.nombre}.`,
    botones: [['', 'Volver'], ['pasar', j.liberado ? 'Ya no pasar' : 'Pasar a otro aparato'], ['quitar', 'Quitar de la tribuna', 'peligro']],
  });
  if (que === 'quitar') mandar('quitar', { id: j.id });
  if (que === 'pasar') mandar('liberar', { id: j.id });
}

$('#correr').addEventListener('click', async () => {
  const faltan = e.jugadores.filter((j) => j.reno !== null && !j.entra);
  if (faltan.length) {
    const que = await preguntar({
      titulo: '¿Corren sin ellos?', texto: `${lista(faltan.map((j) => j.nombre))} ${faltan.length > 1 ? 'no han pagado y se quedan mirando' : 'no ha pagado y se queda mirando'} esta carrera.`,
      botones: [['', 'Esperar los pagos'], ['si', 'Que corran', 'peligro']],
    });
    if (!que) return;
  }
  mandar('correr');
});
$('#otra').addEventListener('click', () => mandar('otra'));
$('#cancelar').addEventListener('click', async () => {
  const que = await preguntar({ titulo: '¿Cancelar la carrera?', texto: 'Vuelven a la línea de salida y se conservan los pagos. El siguiente orden se sortea de nuevo.', botones: [['', 'Seguir corriendo'], ['si', 'Cancelar la carrera', 'peligro']] });
  if (que && e.estado === 'carrera') mandar('cancelar');
});
$('#reiniciar').addEventListener('click', async () => {
  const que = await preguntar({ titulo: '¿Reiniciar todo?', texto: 'Salen todas las personas y se borran los pagos y los puntos. Cada quien tendrá que entrar de nuevo.', botones: [['', 'Volver'], ['si', 'Reiniciar todo', 'peligro']] });
  if (que) mandar('reiniciar');
});
$('#pantalla').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
document.addEventListener('fullscreenchange', () => { $('#pantalla').textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa'; });

// -- Conexión ----------------------------------------------------------------

function conectar() {
  const canal = new EventSource('/host/eventos');
  canal.addEventListener('catalogo', (ev) => { catalogo = JSON.parse(ev.data); prepararOpciones(); });
  canal.addEventListener('estado', (ev) => {
    const antes = e;
    e = JSON.parse(ev.data);
    $('#corte').hidden = true;
    pintar(antes);
    novedades(antes);
  });
  canal.addEventListener('gritos', (ev) => {
    JSON.parse(ev.data).forEach((n, i) => { if (n) { pista?.animar(i, n); animo = Math.min(1, animo + n * .04); } });
  });
  canal.addEventListener('error', () => {
    $('#corte').hidden = false;
    if (canal.readyState === EventSource.CLOSED) setTimeout(conectar, 2000);
  });
}
conectar();

abrirPista($('#pista'), {
  alEstallar: () => sonido.cohete(),
  alCasco: (i) => sonido.casco(((i + .5) / (e?.cuantos ?? 8) - .5) * 1.2),
  alRendirse: () => { pista = null; $('#pista').classList.remove('lista'); if (e) pintar(e); },
}).then((p) => {
  pista = p;
  if (!p) { if (e) pintar(e); return; }
  if (e) pintarPista();
  p.andar();
  $('#pista').classList.add('lista');
});
