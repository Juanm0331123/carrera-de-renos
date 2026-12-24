// La carrera completa sale de tres datos: la semilla, el orden de llegada sorteado y la duración.
// Con ellos, el servidor y todas las pantallas dibujan exactamente lo mismo.

export const PRESENTACION = 10;
const RITMO = 15;
const PASO = .1;
const LENTA = .3;

export function dado(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cada reno acelera y afloja a su manera; al final la curva se ajusta para que cruce justo cuando le toca.
function correr(azar, llegada, largo) {
  const nudos = Array.from({ length: Math.ceil(llegada / 2.8) + 2 }, () => azar() * 2 - 1);
  const tirones = Array.from({ length: 3 }, (_, k) => ({ en: llegada * (.12 + azar() * .72), dura: 1.6 + azar() * 1.6, fuerza: k < 2 ? .16 + azar() * .14 : -.2 - azar() * .1 }));
  const tabla = [0];
  const pasos = Math.ceil(llegada / PASO);
  const empuje = 6 + azar() * 3;
  for (let k = 0; k < pasos; k++) {
    const t = (k + .5) * PASO;
    const n = t / 2.8;
    const i = Math.floor(n);
    const suave = (1 - Math.cos((n - i) * Math.PI)) / 2;
    let v = 1 + .13 * (nudos[i] * (1 - suave) + nudos[i + 1] * suave);
    for (const x of tirones) v += x.fuerza * Math.exp(-(((t - x.en) / x.dura) ** 2));
    tabla.push(tabla[k] + v * Math.min(1, t * t / (t * t + 5 / empuje)));
  }
  const entero = llegada / PASO;
  const total = tabla[pasos - 1] + (tabla[pasos] - tabla[pasos - 1]) * (entero - pasos + 1);
  return tabla.map((x) => (x / total) * largo);
}

export function trazar({ semilla, orden, duracion }) {
  const azar = dado(semilla);
  const largo = duracion * RITMO;
  const llegadas = [];
  let t = duracion;
  orden.forEach((reno, k) => {
    if (k === 1) t += azar() < .45 ? .06 + azar() * .1 : .18 + azar() * .42;
    if (k > 1) t += .1 + azar() * .36;
    llegadas[reno] = t;
  });
  const curvas = orden.map((_, reno) => correr(azar, llegadas[reno], largo));
  const tercero = llegadas[orden[Math.min(2, orden.length - 1)]];
  const lenta = { desde: duracion - .75, hasta: Math.min(tercero, duracion + .9) + .12 };
  const ultima = llegadas[orden.at(-1)];
  return { semilla, orden, duracion, largo, llegadas, curvas, lenta, total: ultima + (lenta.hasta - lenta.desde) * (1 / LENTA - 1) + 3 };
}

// Al cruzar la meta el tiempo de la pantalla corre más lento que el de la carrera.
export function aCarrera({ lenta }, real) {
  if (real <= lenta.desde) return real;
  const dentro = (real - lenta.desde) * LENTA;
  return dentro < lenta.hasta - lenta.desde ? lenta.desde + dentro : lenta.hasta + real - lenta.desde - (lenta.hasta - lenta.desde) / LENTA;
}

export function avance(plan, reno, t) {
  if (t <= 0) return 0;
  const llegada = plan.llegadas[reno];
  if (t >= llegada) return plan.largo + 34 * (1 - Math.exp(-(t - llegada) * RITMO / 34));
  const k = t / PASO;
  const i = Math.floor(k);
  const c = plan.curvas[reno];
  return c[i] + (c[i + 1] - c[i]) * (k - i);
}

export const velocidad = (plan, reno, t) => (avance(plan, reno, t + .12) - avance(plan, reno, t - .12)) / (t < .12 ? t + .12 : .24);

export function ordenEn(plan, t) {
  const sitio = plan.orden.map((_, reno) => avance(plan, reno, t));
  const paso = (r) => (t >= plan.llegadas[r] ? 1e6 - plan.llegadas[r] : sitio[r]);
  return plan.orden.map((_, reno) => reno).sort((a, b) => paso(b) - paso(a) || a - b);
}

// Qué tan emocionante queda: muchos cambios de puesto, el grupo junto y un final sin ganador cantado.
export function emocion(plan) {
  let puntos = 0;
  let antes = null;
  for (let t = 3; t < plan.duracion; t += 1) {
    const orden = ordenEn(plan, t);
    const sitios = orden.map((r) => avance(plan, r, t));
    if (antes && orden[0] !== antes[0]) puntos += 3;
    if (antes) puntos += orden.filter((r, i) => r !== antes[i]).length * .15;
    puntos -= Math.max(0, sitios[0] - sitios.at(-1) - 24) * .4;
    puntos -= Math.max(0, sitios[0] - sitios[1] - 5) * .5;
    if (t > plan.duracion * .5 && t < plan.duracion * .88 && orden[0] === plan.orden[0]) puntos -= 1;
    antes = orden;
  }
  return puntos;
}
