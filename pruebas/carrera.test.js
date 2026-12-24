import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Carrera, ErrorDeJuego, PUNTOS, prepararCarrera, sortearOrden } from '../carrera.js';
import { PRESENTACION, aCarrera, avance, ordenEn, trazar } from '../publico/plan.js';
import { RENOS } from '../publico/renos.js';

const nueva = (nombres = ['Ana', 'Beto', 'Caro'], ajustes = {}) => {
  const c = new Carrera();
  const js = nombres.map((n) => c.entrar(n));
  c.configurar({ duracion: 30, ...ajustes });
  return { c, js };
};
const falla = (que, patron) => assert.throws(que, (e) => e instanceof ErrorDeJuego && patron.test(e.message));
// Termina la carrera de una vez, con el orden que pida la prueba.
const llegar = (c, orden) => {
  clearTimeout(c.reloj);
  if (orden) c.plan = { ...c.plan, orden };
  c.llegar();
};
const EN_FILA = [0, 1, 2, 3, 4, 5, 6, 7];

test('cada reno gana una de cada ocho veces y todos los órdenes son completos', () => {
  const gana = Array(8).fill(0);
  const vueltas = 40_000;
  for (let i = 0; i < vueltas; i++) {
    const orden = sortearOrden(8);
    assert.equal(new Set(orden).size, 8);
    gana[orden[0]] += 1;
  }
  // Con 7 grados de libertad, un azar parejo pasa de 35 menos de una vez en cien mil.
  const esperado = vueltas / 8;
  assert.ok(gana.reduce((s, n) => s + (n - esperado) ** 2 / esperado, 0) < 35, gana.join(' '));
});

test('la carrera que se ve termina exactamente en el orden sorteado', () => {
  for (const cuantos of [4, 6, 8]) for (const duracion of [30, 45, 60]) {
    const plan = trazar(prepararCarrera(cuantos, duracion));
    assert.deepEqual(ordenEn(plan, 999), plan.orden);
    assert.equal(plan.llegadas[plan.orden[0]], duracion);
    for (let k = 1; k < cuantos; k++) assert.ok(plan.llegadas[plan.orden[k]] > plan.llegadas[plan.orden[k - 1]]);
    for (let r = 0; r < cuantos; r++) for (let t = 0; t < plan.llegadas[r]; t += .5) assert.ok(avance(plan, r, t + .5) > avance(plan, r, t), 'ningún reno se devuelve');
    assert.ok(aCarrera(plan, plan.total) > Math.max(...plan.llegadas), 'todos alcanzan a llegar antes del podio');
  }
});

test('dos pantallas con los mismos datos dibujan lo mismo', () => {
  const datos = prepararCarrera(8, 45);
  assert.deepEqual(trazar(datos), trazar(JSON.parse(JSON.stringify(datos))));
});

test('se entra con nombre propio y no se repite', () => {
  const { c } = nueva(['Ana']);
  falla(() => c.entrar(' a '), /2 letras/);
  falla(() => c.entrar('ANÁ'), /Ya hay alguien/);
  assert.equal(c.entrar('  Luis   Miguel ').nombre, 'Luis Miguel');
});

test('sin valor se juega por puntos y corre quien escogió reno', () => {
  const { c, js: [ana, beto, caro] } = nueva();
  falla(() => c.correr(), /nadie escoge/);
  c.elegir(ana, { reno: 0 });
  c.elegir(beto, { reno: 3 });
  falla(() => c.elegir(ana, { boletas: 2 }), /por puntos/);
  falla(() => c.pagar(ana.id, true, 1), /valor de la boleta/);
  c.correr();
  assert.equal(caro.corre, false);
  llegar(c, EN_FILA);
  assert.deepEqual([ana.puntos, beto.puntos, caro.puntos], [PUNTOS[0], PUNTOS[3], 0]);
  assert.equal(c.resultado.pozo, 0);
  assert.deepEqual(c.resultado.ganadores.map((g) => g.nombre), ['Ana']);
});

test('con valor solo corre quien pagó y el pozo es valor por boletas', () => {
  const { c, js: [ana, beto, caro] } = nueva(undefined, { valor: 5000 });
  c.elegir(ana, { reno: 0, boletas: 3 });
  c.elegir(beto, { reno: 1 });
  c.elegir(caro, { reno: 2 });
  falla(() => c.correr(), /al menos un pago/);
  c.pagar(ana.id, true, 3);
  c.pagar(beto.id, true, 1);
  assert.equal(c.pozo(), 20_000);
  c.correr();
  llegar(c, [2, 1, 0, 3, 4, 5, 6, 7]);
  // El reno de Caro llegó primero, pero Caro no pagó: gana el mejor ubicado con boletas.
  assert.equal(c.resultado.premiado, 1);
  assert.deepEqual([ana.ganado, beto.ganado, caro.ganado], [0, 20_000, 0]);
  assert.equal(caro.puntos, 0);
});

test('el pozo se reparte por boletas y no se pierde ni un peso', () => {
  const { c, js: [ana, beto, caro] } = nueva(undefined, { valor: 100 });
  c.elegir(ana, { reno: 4, boletas: 1 });
  c.elegir(beto, { reno: 4, boletas: 2 });
  c.elegir(caro, { reno: 0, boletas: 1 });
  for (const j of [ana, beto, caro]) c.pagar(j.id, true, j.boletas);
  c.correr();
  llegar(c, [4, 0, 1, 2, 3, 5, 6, 7]);
  assert.equal(ana.ganado + beto.ganado, 400);
  assert.deepEqual([ana.ganado, beto.ganado], [134, 266]);
});

test('con el pago marcado se cambia de reno, pero no se bajan boletas ni cambia el valor', () => {
  const { c, js: [ana] } = nueva(undefined, { valor: 2000 });
  falla(() => c.pagar(ana.id, true, 1), /no escoge reno/);
  c.elegir(ana, { reno: 5, boletas: 2 });
  falla(() => c.pagar(ana.id, true, 1), /acaba de cambiar a 2 boletas/);
  c.pagar(ana.id, true, 2);
  c.elegir(ana, { reno: 1 });
  assert.equal(ana.pagadas, 2);
  falla(() => c.elegir(ana, { boletas: 1 }), /Ya pagaste/);
  falla(() => c.configurar({ valor: 3000 }), /Ya hay pagos/);
  c.elegir(ana, { boletas: 3 });
  assert.equal(c.pozo(), 4000);
  c.elegir(ana, { reno: 7 });
  falla(() => c.configurar({ cuantos: 6 }), /reno que saldría/);
  c.pagar(ana.id, false);
  c.configurar({ cuantos: 6 });
  assert.equal(ana.reno, null);
});

test('no se aceptan ajustes ni apuestas fuera de rango', () => {
  const { c, js: [ana] } = nueva();
  for (const malo of [{ cuantos: 5 }, { duracion: 1 }, { valor: -1 }, { valor: 1.5 }, { valor: 1_000_001 }, { valor: '5000' }]) falla(() => c.configurar(malo), /./);
  for (const reno of [-1, 8, 1.5, '1', null]) falla(() => c.elegir(ana, { reno }), /no corre/);
  c.configurar({ valor: 1000 });
  for (const boletas of [0, 4, 2.5]) falla(() => c.elegir(ana, { boletas }), /de 1 a 3/);
});

test('durante la carrera no se tocan apuestas; cancelar conserva los pagos', () => {
  const { c, js: [ana, beto] } = nueva(undefined, { valor: 1000 });
  c.elegir(ana, { reno: 0 });
  c.pagar(ana.id, true, 1);
  c.correr();
  falla(() => c.elegir(beto, { reno: 1 }), /cerradas/);
  falla(() => c.pagar(ana.id, false), /antes de la carrera/);
  falla(() => c.configurar({ valor: 2000 }), /antes de la carrera/);
  falla(() => c.quitar(ana.id), /en la carrera/);
  const tarde = c.entrar('Tarde');
  assert.equal(c.vistaJugador(tarde).yo.corre, false);
  c.cancelar();
  assert.equal(c.estado, 'apuestas');
  assert.equal(ana.pagadas, 1);
  assert.equal(c.numero, 1);
});

test('otra carrera conserva el reno y los puntos, y hay que pagar de nuevo', () => {
  const { c, js: [ana] } = nueva(undefined, { valor: 1000 });
  c.elegir(ana, { reno: 2, boletas: 2 });
  c.pagar(ana.id, true, 2);
  c.correr();
  llegar(c, [2, 0, 1, 3, 4, 5, 6, 7]);
  c.otra();
  assert.deepEqual([ana.reno, ana.boletas, ana.pagadas, ana.puntos, ana.ganado, c.numero, c.pozo()], [2, 2, 0, 10, 2000, 2, 0]);
});

test('la tabla empata puestos y desempata el orden por victorias', () => {
  const { c, js: [ana, beto, caro] } = nueva();
  Object.assign(ana, { puntos: 10 });
  Object.assign(beto, { puntos: 10, victorias: 1 });
  Object.assign(caro, { puntos: 4 });
  assert.deepEqual(c.posiciones().map((j) => [j.nombre, j.puesto]), [['Beto', 1], ['Ana', 1], ['Caro', 3]]);
});

test('nadie ve el resultado antes de la salida', () => {
  const { c, js: [ana] } = nueva();
  c.elegir(ana, { reno: 0 });
  assert.equal(c.vistaJugador(ana).plan, null);
  assert.ok(!JSON.stringify(c.vistaHost()).includes('semilla'));
});

test('los gritos se juntan, tienen tope y no cambian el orden', async () => {
  const gritos = [];
  const c = new Carrera({ alGritar: (g) => gritos.push(g) });
  const ana = c.entrar('Ana');
  c.elegir(ana, { reno: 3 });
  c.animar(ana, 5);
  c.correr();
  const { orden } = c.plan;
  for (const n of [1, 500, 'x']) c.animar(ana, n);
  await new Promise((r) => { setTimeout(r, 300); });
  assert.deepEqual(gritos, [[0, 0, 0, 10, 0, 0, 0, 0]]);
  assert.equal(c.plan.orden, orden);
  clearTimeout(c.reloj);
});

test('si el servidor se cae a mitad de carrera, sigue donde iría', async () => {
  const { c, js: [ana] } = nueva();
  c.elegir(ana, { reno: 0 });
  c.correr();
  clearTimeout(c.reloj);
  const respaldo = JSON.parse(JSON.stringify(c.aJSON()));
  const sigue = new Carrera();
  sigue.restaurar({ ...respaldo, inicio: Date.now() - 15_000 });
  assert.ok(Math.abs(sigue.comun().lleva - 15_000) < 100);
  assert.ok(sigue.porClave(ana.clave));
  clearTimeout(sigue.reloj);
  // Si la carrera ya habría terminado, entrega el resultado de una.
  const tarde = new Carrera();
  tarde.restaurar({ ...respaldo, inicio: Date.now() - 600_000 });
  await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(tarde.estado, 'podio');
  assert.deepEqual(tarde.resultado.orden, respaldo.plan.orden);
});

test('pasar a otro aparato cambia la clave y conserva todo', () => {
  const { c, js: [ana] } = nueva();
  c.elegir(ana, { reno: 6 });
  const { clave } = ana;
  c.liberar(ana.id);
  const otra = c.entrar('ana');
  assert.equal(otra.id, ana.id);
  assert.notEqual(otra.clave, clave);
  assert.equal(otra.reno, 6);
  assert.equal(c.porClave(clave), undefined);
});

test('hay ocho renos con nombre, color y voz propios', () => {
  assert.equal(RENOS.length, 8);
  for (const dato of ['nombre', 'clave', 'color']) assert.equal(new Set(RENOS.map((r) => r[dato])).size, 8);
  assert.equal(PRESENTACION, 10);
});
