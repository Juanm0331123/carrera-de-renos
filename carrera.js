import { randomBytes, randomInt } from 'node:crypto';
import { PRESENTACION, emocion, trazar } from './publico/plan.js';

export const CUANTOS = [4, 6, 8];
export const DURACIONES = [30, 45, 60];
export const PUNTOS = [10, 7, 5, 4, 3, 2, 1, 0];
export const TOPE_BOLETAS = 3;
const TOPE_VALOR = 1_000_000;
const TOPE_JUGADORES = 40;
const TOPE_GRITOS = 8;

export class ErrorDeJuego extends Error {}
const exigir = (condicion, mensaje) => { if (!condicion) throw new ErrorDeJuego(mensaje); };
const limpiar = (texto, largo) => String(texto ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, largo).trim();
const comparable = (nombre) => nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const suma = (lista) => lista.reduce((total, n) => total + n, 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Baraja de Fisher-Yates con el azar del sistema: cada orden de llegada sale con la misma probabilidad.
export function sortearOrden(cuantos) {
  const orden = Array.from({ length: cuantos }, (_, i) => i);
  for (let i = cuantos - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [orden[i], orden[j]] = [orden[j], orden[i]];
  }
  return orden;
}

// El orden ya está sorteado. Entre varias formas de llegar a él se escoge la más emocionante.
export function prepararCarrera(cuantos, duracion) {
  const orden = sortearOrden(cuantos);
  let mejor = null;
  for (let k = 0; k < 40; k++) {
    const semilla = randomInt(2 ** 32);
    const nota = emocion(trazar({ semilla, orden, duracion }));
    if (!mejor || nota > mejor.nota) mejor = { nota, semilla };
  }
  return { semilla: mejor.semilla, orden, duracion };
}

export class Carrera {
  constructor({ alCambiar = () => {}, alGritar = () => {}, rapidez = 1 } = {}) {
    this.alCambiar = alCambiar;
    this.alGritar = alGritar;
    this.rapidez = rapidez;
    this.reloj = null;
    this.vaciar();
  }

  vaciar() {
    clearTimeout(this.reloj);
    Object.assign(this, { estado: 'apuestas', numero: 1, cuantos: 8, duracion: 45, valor: 0, plan: null, inicio: 0, resultado: null, historial: [], jugadores: new Map(), gritos: null });
  }

  // -- Personas ----------------------------------------------------------

  entrar(nombreCrudo) {
    const nombre = limpiar(nombreCrudo, 18);
    exigir(nombre.length >= 2, 'Escribe tu nombre, de 2 letras en adelante.');
    const igual = [...this.jugadores.values()].find((j) => comparable(j.nombre) === comparable(nombre));
    if (igual?.liberado) {
      igual.liberado = false;
      igual.clave = randomBytes(18).toString('base64url');
      this.cambio();
      return igual;
    }
    exigir(!igual, `Ya hay alguien que se llama ${nombre}. Agrega tu apellido, o pide al host que pase tu boleta a este aparato.`);
    exigir(this.jugadores.size < TOPE_JUGADORES, 'La tribuna está llena.');
    const jugador = {
      id: randomBytes(6).toString('hex'), clave: randomBytes(18).toString('base64url'), nombre,
      reno: null, boletas: 1, pagadas: 0, corre: false, puntos: 0, ganado: 0, victorias: 0, conexiones: 0, liberado: false,
    };
    this.jugadores.set(jugador.id, jugador);
    this.cambio();
    return jugador;
  }

  porClave(clave) { return clave ? [...this.jugadores.values()].find((j) => j.clave === clave) : undefined; }

  quitar(id) {
    const jugador = this.jugadores.get(id);
    exigir(jugador, 'Esa persona ya no está.');
    exigir(this.estado !== 'carrera' || !jugador.corre, 'Está en la carrera. Espera a que lleguen a la meta.');
    this.jugadores.delete(id);
    this.cambio();
  }

  liberar(id) {
    const jugador = this.jugadores.get(id);
    exigir(jugador, 'Esa persona ya no está.');
    jugador.liberado = !jugador.liberado;
    this.cambio();
  }

  // -- Apuestas ----------------------------------------------------------

  configurar({ cuantos, duracion, valor }) {
    exigir(this.estado === 'apuestas', 'Eso se cambia antes de la carrera.');
    if (valor !== undefined && valor !== this.valor) {
      exigir(Number.isInteger(valor) && valor >= 0 && valor <= TOPE_VALOR, 'El valor de la boleta va hasta $1.000.000.');
      exigir(!this.recaudadas(), 'Ya hay pagos marcados. Quítalos antes de cambiar el valor.');
    }
    if (cuantos !== undefined) exigir(CUANTOS.includes(cuantos), 'Ese número de renos no existe.');
    if (duracion !== undefined) exigir(DURACIONES.includes(duracion), 'Esa duración no existe.');
    const fuera = [...this.jugadores.values()].filter((j) => j.reno !== null && j.reno >= (cuantos ?? this.cuantos));
    exigir(!fuera.some((j) => j.pagadas), 'Hay boletas pagadas por un reno que saldría. Quita esos pagos primero.');
    for (const j of fuera) j.reno = null;
    Object.assign(this, { cuantos: cuantos ?? this.cuantos, duracion: duracion ?? this.duracion, valor: valor ?? this.valor });
    this.cambio();
  }

  elegir(jugador, { reno, boletas }) {
    exigir(this.estado === 'apuestas', 'Las apuestas están cerradas.');
    if (boletas !== undefined) {
      exigir(this.valor > 0, 'En esta carrera se juega por puntos, sin boletas.');
      exigir(Number.isInteger(boletas) && boletas >= 1 && boletas <= TOPE_BOLETAS, `Puedes llevar de 1 a ${TOPE_BOLETAS} boletas.`);
      exigir(boletas >= jugador.pagadas, 'Ya pagaste más boletas. Para llevar menos, pídele al host que quite tu pago.');
    }
    if (reno !== undefined) exigir(Number.isInteger(reno) && reno >= 0 && reno < this.cuantos, 'Ese reno no corre hoy.');
    Object.assign(jugador, { reno: reno ?? jugador.reno, boletas: boletas ?? jugador.boletas });
    this.cambio();
  }

  pagar(id, pagado, boletas) {
    exigir(this.estado === 'apuestas', 'Los pagos se marcan antes de la carrera.');
    exigir(this.valor > 0, 'Primero escribe el valor de la boleta.');
    const jugador = this.jugadores.get(id);
    exigir(jugador, 'Esa persona ya no está.');
    exigir(!pagado || jugador.reno !== null, `${jugador.nombre} todavía no escoge reno.`);
    exigir(!pagado || boletas === jugador.boletas, `${jugador.nombre} acaba de cambiar a ${plural(jugador.boletas, 'boleta', 'boletas')}. Revisa el valor y marca otra vez.`);
    jugador.pagadas = pagado ? jugador.boletas : 0;
    this.cambio();
  }

  recaudadas() { return suma([...this.jugadores.values()].map((j) => j.pagadas)); }
  pozo() { return this.recaudadas() * this.valor; }
  entra(j) { return j.reno !== null && (this.valor === 0 || j.pagadas > 0); }

  // -- La carrera --------------------------------------------------------

  correr() {
    exigir(this.estado === 'apuestas', 'La carrera ya empezó.');
    const van = [...this.jugadores.values()].filter((j) => this.entra(j));
    exigir(van.length > 0, this.valor ? 'Falta marcar al menos un pago.' : 'Todavía nadie escoge reno.');
    for (const j of this.jugadores.values()) j.corre = this.entra(j);
    this.plan = prepararCarrera(this.cuantos, this.duracion);
    this.inicio = Date.now();
    this.estado = 'carrera';
    this.programar();
    this.cambio();
  }

  dura() { return ((PRESENTACION + trazar(this.plan).total) * 1000) / this.rapidez; }

  programar() {
    clearTimeout(this.reloj);
    this.reloj = setTimeout(() => this.llegar(), Math.max(0, this.inicio + this.dura() - Date.now()));
  }

  // El pozo es de quienes apostaron al primer reno que llegue con boletas: siempre alguien gana.
  llegar() {
    const van = [...this.jugadores.values()].filter((j) => j.corre);
    const { orden } = this.plan;
    const premiado = orden.find((reno) => van.some((j) => j.reno === reno));
    const pozo = this.pozo();
    const dichosos = van.filter((j) => j.reno === premiado);
    const boletas = suma(dichosos.map((j) => j.pagadas || 1));
    // Se reparte por boletas; lo que no alcanza a dividirse va de a peso a los primeros de la lista.
    const premios = new Map(dichosos.map((j) => [j.id, Math.floor((pozo * (j.pagadas || 1)) / boletas)]));
    let suelto = pozo - suma([...premios.values()]);
    for (const j of dichosos) if (suelto > 0) { premios.set(j.id, premios.get(j.id) + 1); suelto -= 1; }
    for (const j of van) {
      const puesto = orden.indexOf(j.reno);
      j.puntos += PUNTOS[puesto];
      j.ganado += premios.get(j.id) ?? 0;
      if (puesto === 0) j.victorias += 1;
    }
    this.resultado = {
      numero: this.numero, orden, premiado: premiado ?? null, pozo, valor: this.valor,
      ganadores: dichosos.map((j) => ({ id: j.id, nombre: j.nombre, boletas: j.pagadas || 1, premio: premios.get(j.id) })),
      apuestas: van.map((j) => ({ id: j.id, nombre: j.nombre, reno: j.reno, puntos: PUNTOS[orden.indexOf(j.reno)] })),
    };
    this.historial.push({ numero: this.numero, reno: orden[0], ganadores: this.resultado.ganadores.map((g) => g.nombre), pozo });
    this.estado = 'podio';
    this.cambio();
  }

  cancelar() {
    exigir(this.estado === 'carrera', 'No hay una carrera en juego.');
    clearTimeout(this.reloj);
    Object.assign(this, { estado: 'apuestas', plan: null });
    for (const j of this.jugadores.values()) j.corre = false;
    this.cambio();
  }

  otra() {
    exigir(this.estado === 'podio', 'La carrera no ha terminado.');
    this.numero += 1;
    Object.assign(this, { estado: 'apuestas', plan: null, resultado: null });
    for (const j of this.jugadores.values()) Object.assign(j, { corre: false, pagadas: 0 });
    this.cambio();
  }

  reiniciar() {
    this.vaciar();
    this.cambio();
  }

  // Los gritos solo animan la pantalla: el orden ya se sorteó.
  animar(jugador, veces) {
    if (this.estado !== 'carrera' || jugador.reno === null) return;
    const n = Math.min(TOPE_GRITOS, Math.max(1, Math.floor(Number(veces) || 1)));
    if (!this.gritos) {
      this.gritos = Array(this.cuantos).fill(0);
      setTimeout(() => { const g = this.gritos; this.gritos = null; if (g) this.alGritar(g); }, 250);
    }
    if (jugador.reno < this.gritos.length) this.gritos[jugador.reno] += n;
  }

  // -- Lo que ve cada quien ----------------------------------------------

  cambio() {
    this.guardar?.();
    this.alCambiar();
  }

  posiciones() {
    const lista = [...this.jugadores.values()].map(({ id, nombre, puntos, ganado, victorias }) => ({ id, nombre, puntos, ganado, victorias }));
    lista.sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias || a.nombre.localeCompare(b.nombre, 'es'));
    return lista.map((j) => ({ ...j, puesto: 1 + lista.filter((x) => x.puntos > j.puntos).length }));
  }

  comun() {
    return {
      estado: this.estado, numero: this.numero, cuantos: this.cuantos, duracion: this.duracion, valor: this.valor, pozo: this.pozo(),
      plan: this.estado === 'carrera' ? this.plan : null, lleva: this.estado === 'carrera' ? (Date.now() - this.inicio) * this.rapidez : 0,
      resultado: this.resultado, posiciones: this.posiciones(), rapidez: this.rapidez,
      apuestas: [...this.jugadores.values()].filter((j) => (this.estado === 'carrera' ? j.corre : j.reno !== null)).map((j) => ({ nombre: j.nombre, reno: j.reno, boletas: j.boletas, pagada: this.entra(j) })),
    };
  }

  vistaHost() {
    return {
      ...this.comun(), historial: this.historial, recaudadas: this.recaudadas(),
      jugadores: [...this.jugadores.values()].map((j) => ({
        id: j.id, nombre: j.nombre, conectado: j.conexiones > 0, liberado: j.liberado, reno: j.reno, boletas: j.boletas, pagadas: j.pagadas, corre: j.corre, entra: this.entra(j),
      })),
    };
  }

  vistaJugador(j) {
    return {
      ...this.comun(), personas: this.jugadores.size,
      yo: { id: j.id, nombre: j.nombre, reno: j.reno, boletas: j.boletas, pagadas: j.pagadas, corre: j.corre, entra: this.entra(j), puntos: j.puntos, ganado: j.ganado },
    };
  }

  // -- Respaldo ----------------------------------------------------------

  aJSON() {
    const { estado, numero, cuantos, duracion, valor, plan, inicio, resultado, historial } = this;
    return { estado, numero, cuantos, duracion, valor, plan, inicio, resultado, historial, jugadores: [...this.jugadores.values()].map(({ conexiones, ...resto }) => resto) };
  }

  // Si el servidor se cae a mitad de la carrera, al volver sigue donde iría o entrega el resultado.
  restaurar({ jugadores, ...datos }) {
    this.vaciar();
    Object.assign(this, datos);
    this.jugadores = new Map(jugadores.map((j) => [j.id, { ...j, conexiones: 0 }]));
    if (this.estado === 'carrera') this.programar();
  }
}
