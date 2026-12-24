import { avance } from '/plan.js';
import { RENOS } from '/renos.js';

export const $ = (selector, raiz = document) => raiz.querySelector(selector);
export const $$ = (selector, raiz = document) => [...raiz.querySelectorAll(selector)];
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const lista = (nombres) => new Intl.ListFormat('es').format(nombres);
export const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === false || valor == null) continue;
    if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (clave === 'clase') nodo.className = valor;
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  }
  nodo.append(...hijos.flat().filter((h) => h != null && h !== false));
  return nodo;
}

export async function pedir(ruta, datos = {}) {
  let respuesta;
  try {
    respuesta = await fetch(ruta, { method: 'POST', headers: { 'content-type': 'application/json', 'x-renos': '1' }, body: JSON.stringify(datos) });
  } catch {
    throw new Error('No hay conexión con el juego. Revisa tu internet o que sigas en la misma red.');
  }
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw Object.assign(new Error(cuerpo.error ?? 'No se pudo. Intenta otra vez.'), { codigo: respuesta.status });
  return cuerpo;
}

const PAPELES = ['#e02a37', '#2f73ea', '#f7bd2b', '#1fa65c', '#f0479c', '#f07a22', '#8d52e6', '#fff6e6'];
export function celebrar(papeles = 160) {
  if (sinMovimiento()) return;
  document.querySelector('.confeti')?.remove();
  const lienzo = el('canvas', { clase: 'confeti', 'aria-hidden': 'true' });
  document.body.append(lienzo);
  const escala = Math.min(devicePixelRatio, 1.5);
  const ancho = lienzo.width = innerWidth * escala;
  const alto = lienzo.height = innerHeight * escala;
  const c = lienzo.getContext('2d');
  const hojas = Array.from({ length: papeles }, (_, i) => ({
    x: Math.random() * ancho, y: -Math.random() * alto * .9 - 20, lado: (6 + Math.random() * 9) * escala,
    cae: (.17 + Math.random() * .2) * alto, vaiven: Math.random() * 6, giro: Math.random() * 6, gira: 2 + Math.random() * 5, color: PAPELES[i % PAPELES.length],
  }));
  let antes = performance.now();
  const cuadro = (ahora) => {
    if (!lienzo.isConnected) return;
    const dt = Math.min(.05, (ahora - antes) / 1000);
    antes = ahora;
    c.clearRect(0, 0, ancho, alto);
    let vivos = 0;
    for (const p of hojas) {
      p.y += p.cae * dt;
      p.giro += p.gira * dt;
      if (p.y > alto + 30) continue;
      vivos += 1;
      c.save();
      c.translate(p.x + Math.sin(p.giro * .6 + p.vaiven) * 22 * escala, p.y);
      c.rotate(p.giro * .5);
      c.scale(1, Math.cos(p.giro));
      c.fillStyle = p.color;
      c.fillRect(-p.lado / 2, -p.lado * .35, p.lado, p.lado * .7);
      c.restore();
    }
    if (vivos) requestAnimationFrame(cuadro);
    else lienzo.remove();
  };
  requestAnimationFrame(cuadro);
}

export const dinero = (n) => `$${n.toLocaleString('es-CO', { useGrouping: 'always' })}`;

export function vestir(nodo, i) {
  nodo.style.setProperty('--c', RENOS[i].color);
  nodo.style.setProperty('--o', RENOS[i].hondo);
  nodo.style.setProperty('--t', RENOS[i].tinta);
  return nodo;
}
export const dorsal = (i) => vestir(el('span', { clase: 'dorsal', 'aria-hidden': 'true' }, String(i + 1)), i);

// Recorrido visto desde arriba: una línea con cada reno en su lugar.
export class Avance {
  constructor(caja) { this.caja = caja; caja.classList.add('avance'); }

  poner(cuantos, propio = null) {
    const clave = `${cuantos} ${propio}`;
    if (clave === this.clave) return;
    this.clave = clave;
    this.fichas = Array.from({ length: cuantos }, (_, i) => { const d = dorsal(i); d.classList.toggle('mio', i === propio); return d; });
    this.caja.replaceChildren(el('i', { clase: 'riel' }), ...this.fichas);
  }

  mover(plan, t) { this.fichas.forEach((f, i) => { const va = Math.min(1, avance(plan, i, Math.max(0, t)) / plan.largo); f.style.left = `${va * 100}%`; f.style.zIndex = Math.round(va * 1000); }); }
}

export function anunciar(texto, clase = '') {
  document.querySelector('.anuncio')?.remove();
  const nodo = el('div', { clase: `anuncio ${clase}`, 'aria-hidden': 'true' }, el('strong', {}, texto));
  document.body.append(nodo);
  setTimeout(() => nodo.remove(), 1300);
}
export function fogonazo() {
  const nodo = el('div', { clase: 'fogonazo', 'aria-hidden': 'true' });
  document.body.append(nodo);
  setTimeout(() => nodo.remove(), 700);
}

// Todo lo que entra a la escena 3D se carga aparte: la página responde de una, y si el equipo no puede, se juega con la línea del recorrido.
export async function abrirPista(lienzo, opciones) {
  if (!document.createElement('canvas').getContext('webgl2')) return null;
  try {
    const { Pista } = await import('/3d/pista.js');
    const pista = new Pista(lienzo, opciones);
    await pista.cargar();
    return pista;
  } catch (error) {
    console.warn('La escena 3D no abrió en este equipo.', error);
    return null;
  }
}
